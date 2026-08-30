/**
 * Assemble the EN 16931 invoice object that invoice-api.xhub expects for
 * Validate and Generate from three sources:
 *
 *   1. fields    — what is printed on the document (Extract Fields)
 *   2. seller    — the issuing company: address, VAT id, bank account, contact
 *   3. buyer     — the recipient, either given directly or looked up in a
 *                  customer table by the name printed in the address block
 *
 * Source 3 is why a customer table exists: neither the buyer's e-mail nor the
 * Leitweg-ID is printed on a legacy PDF. Without them there is no recipient
 * and no buyer reference (BT-10 / BR-DE-15).
 *
 * The numbers are recomputed. What does not add up is reported, not sent.
 * Tax per rate follows BR-S-09: the tax of a rate is base × rate, never the
 * sum of line taxes (3 × 33.33 at 19 % is 19.00, the lines say 18.99 — both
 * are right, the API deliberately does not compare them, neither do we).
 */
import { CHECK, Checks, type Check } from './checks';
import { type DocumentType, isDocumentType } from './document-types';
import type { ExtractedItem, TaxBreakdownLine } from './extract';
import {
	type Address,
	addressFromLines,
	normalizeIban,
	normalizeVatId,
	roundCents,
	textValue,
} from './transforms-de';

export interface SellerInput {
	name?: string;
	street?: string;
	postalCode?: string;
	city?: string;
	countryCode?: string;
	vatId?: string;
	taxId?: string;
	email?: string;
	contact?: { name?: string; phone?: string; email?: string };
	bankAccount?: { iban?: string; bic?: string; bankName?: string };
}

export interface CustomerInput {
	name?: string;
	email?: string;
	/** Buyer reference (BT-10); Leitweg-ID for public-sector buyers. */
	leitwegId?: string;
	buyerReference?: string;
	street?: string;
	postalCode?: string;
	city?: string;
	countryCode?: string;
	vatId?: string;
}

export interface AssembleDefaults {
	currency: string;
	taxRate: number;
	unit: string;
	/** Used when the document has no due date. */
	dueDays: number;
	paymentTermsInvoice: string;
	paymentTermsCreditNote: string;
	paymentMethodDetails: string;
	/** BT-10 is mandatory for German e-invoices in both ZUGFeRD and XRechnung. */
	requireBuyerReference: boolean;
	countryCode: string;
	tolerance: number;
	/** Reason of a document-level allowance when the document prints none (BR-33 wants one). */
	allowanceReason: string;
}

export const DEFAULTS: AssembleDefaults = {
	currency: 'EUR',
	taxRate: 19,
	unit: 'C62',
	dueDays: 0,
	paymentTermsInvoice: 'Payable by {dueDate} without deduction.',
	paymentTermsCreditNote: 'Please quote the credit note number when offsetting.',
	paymentMethodDetails: 'SEPA credit transfer to the account stated',
	requireBuyerReference: true,
	countryCode: 'DE',
	tolerance: 0.02,
	allowanceReason: 'Allowance as stated on the document',
};

export interface AssembleInput {
	fields: Record<string, unknown>;
	/** `auto` (default) reads `fields.documentType`, falls back to the sign of the total. */
	documentType?: 'auto' | DocumentType;
	seller: SellerInput;
	/** Customer table keyed by normalised buyer name (lower-case, single spaces). */
	customers?: Record<string, CustomerInput> | null;
	/** Buyer given directly — wins over the customer table. */
	buyer?: CustomerInput | null;
	defaults?: Partial<AssembleDefaults>;
}

export interface AssembleResult {
	invoice: Record<string, unknown>;
	checks: Check[];
	ok: boolean;
	documentType: DocumentType;
	customerFound: boolean;
	buyerKey: string | null;
	recipient: string | null;
}

/** buyer name → customer table key (lower-case, single spaces) */
export const customerKey = (name: unknown): string =>
	String(name ?? '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();

const TAX_CATEGORY_CODES = ['S', 'Z', 'E', 'AE', 'K', 'G', 'O', 'L', 'M'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function num(v: unknown): number | null {
	if (v === null || v === undefined || v === '') return null;
	const n = typeof v === 'number' ? v : Number(v);
	return Number.isFinite(n) ? n : null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Field aliases: the names Template 06's Read Document used. */
function field<T = unknown>(fields: Record<string, unknown>, ...names: string[]): T | null {
	for (const n of names) {
		const v = fields[n];
		if (v !== undefined && v !== null && v !== '') return v as T;
	}
	return null;
}

function buyerAddressOf(fields: Record<string, unknown>, defaultCountry: string): Address {
	const raw = field(fields, 'buyerAddress', 'buyerLines');
	if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
		const a = raw as Partial<Address>;
		return {
			name: textValue(a.name),
			street: textValue(a.street),
			postalCode: textValue(a.postalCode),
			city: textValue(a.city),
			countryCode: textValue(a.countryCode) ?? defaultCountry,
		};
	}
	return addressFromLines(raw ?? [], defaultCountry);
}

/** One row of the tax summary (BG-23) while it is being built and checked. */
interface TaxRow {
	taxRate: number;
	netAmount: number;
	taxAmount: number;
	/** Net base as printed on the document, when a tax line carried one. */
	printedNet: number | null;
	/** Tax as printed on the document; `null` when computed from the base. */
	printedTax: number | null;
}

const fmt = (n: number) => n.toFixed(2);

export function assembleInvoice(input: AssembleInput): AssembleResult {
	const d = { ...DEFAULTS, ...(input.defaults ?? {}) };
	const fields = input.fields ?? {};
	const checks = new Checks();
	const tol = d.tolerance;

	// ---------- raw amounts ----------
	const rawItems = (field<ExtractedItem[]>(fields, 'items') ?? []).filter(
		(p) => p && typeof p === 'object',
	);
	const rawBreakdown = (field<TaxBreakdownLine[]>(fields, 'taxBreakdown') ?? []).filter(
		(b) => isRecord(b) && num(b.taxRate) !== null && num(b.taxAmount) !== null,
	);
	const printedTotal =
		num(field(fields, 'total', 'grossAmount')) ??
		num(field(fields, 'subtotal', 'netAmount')) ??
		(rawItems.length ? rawItems.reduce((a, p) => a + (num(p.netAmount) ?? 0), 0) : null);

	// ---------- document type ----------
	let type: DocumentType;
	if (input.documentType && input.documentType !== 'auto') {
		type = input.documentType;
	} else {
		const declared = field<string>(fields, 'documentType');
		if (declared !== null && !isDocumentType(declared)) {
			checks.warning(
				CHECK.DOCUMENT_TYPE_AMBIGUOUS,
				`Unknown document type "${declared}" in the fields — resolved from the amounts instead.`,
				'documentType',
			);
		}
		if (isDocumentType(declared)) {
			type = declared;
			if (declared === 'invoice' && printedTotal !== null && printedTotal < 0) {
				type = 'credit_note';
				checks.warning(
					CHECK.DOCUMENT_TYPE_AMBIGUOUS,
					`The document reads as an invoice but its total is negative (${printedTotal}); treated as credit note.`,
					'documentType',
				);
			}
		} else {
			type = printedTotal !== null && printedTotal < 0 ? 'credit_note' : 'invoice';
		}
	}
	const isCreditNote = type === 'credit_note';
	if (type === 'correction' && printedTotal !== null && printedTotal < 0) {
		checks.warning(
			CHECK.DOCUMENT_TYPE_AMBIGUOUS,
			`A correction (384) with a negative total (${printedTotal}) — amounts are kept as printed. A reversal is usually a credit note (381): set Document Type to Credit Note if so.`,
			'documentType',
		);
	}

	// EN 16931: a credit note carries POSITIVE amounts, the type carries the sign (BR-27).
	// One sign for the whole document — a credit note printed positive stays positive,
	// a re-charged line inside a negative credit note becomes a negative-quantity line.
	const sign = isCreditNote && printedTotal !== null && printedTotal < 0 ? -1 : 1;
	const signed = (v: unknown): number | null => {
		const n = num(v);
		return n === null ? null : roundCents(n * sign);
	};

	// ---------- seller ----------
	const s = input.seller ?? {};
	const sellerCountry = (textValue(s.countryCode) ?? d.countryCode).toUpperCase();
	const sellerVat = normalizeVatId(s.vatId);
	const iban = normalizeIban(s.bankAccount?.iban);
	const seller: Record<string, unknown> = {
		name: textValue(s.name),
		street: textValue(s.street),
		postalCode: textValue(s.postalCode),
		city: textValue(s.city),
		countryCode: sellerCountry,
		...(sellerVat ? { vatId: sellerVat } : {}),
		...(textValue(s.taxId) ? { taxId: textValue(s.taxId) } : {}),
		...(textValue(s.email) ? { email: textValue(s.email)!.toLowerCase() } : {}),
		...(s.contact &&
		(textValue(s.contact.name) || textValue(s.contact.phone) || textValue(s.contact.email))
			? {
					contact: {
						...(textValue(s.contact.name) ? { name: textValue(s.contact.name) } : {}),
						...(textValue(s.contact.phone) ? { phone: textValue(s.contact.phone) } : {}),
						...(textValue(s.contact.email) ? { email: textValue(s.contact.email) } : {}),
					},
				}
			: {}),
		...(iban
			? {
					bankAccount: {
						iban,
						...(textValue(s.bankAccount?.bic)
							? { bic: textValue(s.bankAccount?.bic)!.toUpperCase() }
							: {}),
						...(textValue(s.bankAccount?.bankName)
							? { bankName: textValue(s.bankAccount?.bankName) }
							: {}),
					},
				}
			: {}),
	};
	for (const k of ['name', 'street', 'postalCode', 'city'] as const) {
		if (!seller[k]) checks.error(CHECK.SELLER_INCOMPLETE, `Seller ${k} missing.`, `seller.${k}`);
	}
	if (!sellerVat)
		checks.error(CHECK.SELLER_INCOMPLETE, 'Seller VAT ID missing or malformed.', 'seller.vatId');
	if (!iban) {
		checks.error(
			CHECK.SELLER_INCOMPLETE,
			'Seller bank account missing — BR-DE-1 requires payment details (BG-16).',
			'seller.bankAccount',
		);
	}
	if (!seller.contact) {
		checks.error(
			CHECK.SELLER_INCOMPLETE,
			'Seller contact person missing — BR-DE-2.',
			'seller.contact',
		);
	}

	// A different VAT ID on the document than in the seller data means the document
	// landed in the wrong pipeline. That is not a rounding error.
	const vatOnDoc = normalizeVatId(field(fields, 'sellerVatId', 'vatIdOnDocument'));
	if (vatOnDoc && sellerVat && vatOnDoc !== sellerVat) {
		checks.error(
			CHECK.SELLER_VATID_MISMATCH,
			`The document carries VAT ID ${vatOnDoc}, the seller is registered with ${sellerVat}. The document probably belongs to another department or mailbox.`,
			'sellerVatId',
		);
	}

	// ---------- buyer ----------
	const fromDoc = buyerAddressOf(fields, sellerCountry);
	const key = customerKey(fromDoc.name);
	let customer: CustomerInput | null = input.buyer ?? null;
	let customerFound = Boolean(input.buyer);
	if (!customer && input.customers) {
		customer = (key && input.customers[key]) || null;
		customerFound = customer !== null;
		if (!customer) {
			checks.error(
				CHECK.BUYER_UNKNOWN,
				`"${fromDoc.name ?? '(no name in the address block)'}" is not in the customer table (key "${key}"). Without an entry there is no e-mail address and no buyer reference.`,
				'buyer',
			);
		}
	}
	const buyerVat = normalizeVatId(customer?.vatId);
	const buyer: Record<string, unknown> = {
		name: textValue(customer?.name) ?? fromDoc.name,
		street: textValue(customer?.street) ?? fromDoc.street,
		postalCode: textValue(customer?.postalCode) ?? fromDoc.postalCode,
		city: textValue(customer?.city) ?? fromDoc.city,
		countryCode: (
			textValue(customer?.countryCode) ??
			fromDoc.countryCode ??
			sellerCountry
		).toUpperCase(),
		...(buyerVat ? { vatId: buyerVat } : {}),
		...(textValue(customer?.email) ? { email: textValue(customer?.email)!.toLowerCase() } : {}),
	};
	if (!buyer.name)
		checks.error(
			CHECK.BUYER_ADDRESS_INCOMPLETE,
			'The address block has no recipient name.',
			'buyer.name',
		);
	if (!buyer.street || !buyer.postalCode || !buyer.city) {
		checks.error(
			CHECK.BUYER_ADDRESS_INCOMPLETE,
			`Recipient address incomplete: ${JSON.stringify(field(fields, 'buyerAddress', 'buyerLines') ?? [])}`,
			'buyer',
		);
	}

	const buyerReference =
		textValue(customer?.leitwegId) ??
		textValue(customer?.buyerReference) ??
		textValue(field(fields, 'buyerReference'));
	if (!buyerReference && d.requireBuyerReference) {
		checks.error(
			CHECK.BUYER_REFERENCE_MISSING,
			'Buyer reference / Leitweg-ID missing (BT-10, BR-DE-15) — add it to the customer table or the document.',
			'countrySpecific.buyerReference',
		);
	}

	// ---------- tax category for 0 % rows ----------
	const zeroCategory = (() => {
		const c = textValue(field(fields, 'taxCategoryCode'))?.toUpperCase() ?? null;
		return c && TAX_CATEGORY_CODES.includes(c) && c !== 'S' ? c : 'Z';
	})();
	const categoryOf = (rate: number): string => (rate > 0 ? 'S' : zeroCategory);
	const exemption = {
		...(textValue(field(fields, 'taxExemptionReason'))
			? { exemptionReason: textValue(field(fields, 'taxExemptionReason')) }
			: {}),
		...(textValue(field(fields, 'taxExemptionReasonCode'))
			? { exemptionReasonCode: textValue(field(fields, 'taxExemptionReasonCode')) }
			: {}),
	};
	if (zeroCategory === 'AE' && !buyerVat) {
		checks.error(
			CHECK.BUYER_ADDRESS_INCOMPLETE,
			'Reverse charge (tax category AE) needs the buyer VAT ID — add vatId to the customer table.',
			'buyer.vatId',
		);
	}

	// ---------- printed tax breakdown, merged per rate ----------
	const printedRows = new Map<number, { taxRate: number; net: number | null; tax: number }>();
	for (const b of rawBreakdown) {
		const rate = num(b.taxRate) as number;
		const tax = signed(b.taxAmount) as number;
		const net = signed(b.netAmount);
		const e = printedRows.get(rate);
		if (!e) {
			printedRows.set(rate, { taxRate: rate, net, tax });
		} else {
			e.tax = roundCents(e.tax + tax) ?? e.tax;
			e.net = e.net !== null && net !== null ? roundCents(e.net + net) : null;
		}
	}
	const printedRates = [...printedRows.keys()];
	const docTaxRate = num(field(fields, 'taxRate'));
	const singleRate = printedRates.length === 1 ? printedRates[0] : null;

	// ---------- line items ----------
	const withoutRate: number[] = [];
	const items = rawItems.map((p, i) => {
		const position = (num(p.position) ?? 0) > 0 ? (num(p.position) as number) : i + 1;
		const net = signed(p.netAmount) ?? 0;
		const qtyAbs = Math.abs(num(p.quantity) ?? 1) || 1;
		let rate = num(p.taxRate);
		if (rate === null) {
			if (printedRates.length >= 2) {
				withoutRate.push(position);
				rate = d.taxRate;
			} else {
				rate = singleRate ?? docTaxRate ?? d.taxRate;
			}
		}
		const tax = roundCents((net * rate) / 100) ?? 0;
		return {
			position,
			description: textValue(p.description) ?? `Item ${i + 1}`,
			// a negative line keeps a positive unit price (BR-27); the quantity carries the sign
			quantity: net < 0 ? -qtyAbs : qtyAbs,
			unit: textValue(p.unit) ?? d.unit,
			unitPrice: Math.abs(roundCents(net / qtyAbs) ?? 0),
			netAmount: net,
			taxRate: rate,
			taxCategoryCode: categoryOf(rate),
			taxAmount: tax,
			grossAmount: roundCents(net + tax) ?? 0,
		};
	});
	if (withoutRate.length) {
		checks.error(
			CHECK.TAX_MISMATCH,
			`Line item(s) ${withoutRate.join(', ')} carry no tax rate while the document prints ${printedRates.length} rates (${printedRates.join(' %, ')} %) — add a (?<taxRate>…) group to items.line so every line names its rate.`,
			'items',
		);
	}
	const itemsByRate = new Map<number, number>();
	for (const p of items) {
		itemsByRate.set(p.taxRate, roundCents((itemsByRate.get(p.taxRate) ?? 0) + p.netAmount) ?? 0);
	}

	// ---------- totals: BT-106 (line sum), allowance, BT-109 (taxable base) ----------
	const itemsNet = roundCents(items.reduce((a, p) => a + p.netAmount, 0)) ?? 0;
	const allowanceRaw = num(field(fields, 'allowanceAmount'));
	const allowance = allowanceRaw !== null ? Math.abs(roundCents(allowanceRaw) ?? 0) : 0;
	// BT-109 as printed — "Nettobetrag" below an allowance line is the base, not the line sum
	const taxable = signed(field(fields, 'taxableAmount'));
	let subtotal = signed(field(fields, 'subtotal', 'netAmount'));
	if (subtotal === null) {
		subtotal = items.length || taxable === null ? itemsNet : (roundCents(taxable + allowance) ?? 0);
	}
	const base = roundCents(subtotal - allowance) ?? 0;
	if (taxable !== null && Math.abs(base - taxable) > tol) {
		checks.error(
			CHECK.TOTALS_MISMATCH,
			`Net ${fmt(subtotal)} − allowance ${fmt(allowance)} = ${fmt(base)}, the document states ${fmt(taxable)} as taxable amount.`,
			'taxableAmount',
		);
	}
	// the scalar taxAmount field is the printed tax of a single-rate document; with two
	// rates it holds the first VAT line only (occurrence: first) and is not used
	const statedTax = signed(field(fields, 'taxAmount', 'totalTax'));

	// ---------- tax summary rows ----------
	let rows: TaxRow[] = [];
	if (printedRows.size) {
		for (const pr of printedRows.values()) {
			let net = pr.net;
			if (net === null) {
				const fromItems = itemsByRate.get(pr.taxRate);
				if (fromItems !== undefined) net = fromItems;
				else if (printedRows.size === 1) net = base;
			}
			if (net === null) {
				checks.error(
					CHECK.TAX_MISMATCH,
					`No net base for the ${pr.taxRate} % row — neither printed nor derivable from line items.`,
					'taxSummary',
				);
				net = 0;
			}
			rows.push({
				taxRate: pr.taxRate,
				netAmount: net,
				taxAmount: pr.tax,
				printedNet: pr.net,
				printedTax: pr.tax,
			});
		}
	} else if (items.length) {
		for (const [rate, net] of itemsByRate) {
			rows.push({
				taxRate: rate,
				netAmount: net,
				taxAmount: roundCents((net * rate) / 100) ?? 0,
				printedNet: null,
				printedTax: null,
			});
		}
	} else {
		const rate = docTaxRate ?? d.taxRate;
		rows = [
			{
				taxRate: rate,
				netAmount: base,
				taxAmount: statedTax ?? roundCents((base * rate) / 100) ?? 0,
				printedNet: null,
				printedTax: statedTax,
			},
		];
		checks.warning(
			CHECK.DEFAULT_APPLIED,
			`No line items — one tax summary row at ${rate}% over the stated totals.`,
			'taxSummary',
		);
	}
	// a single-rate document with a printed tax total: that is the row's printed tax
	if (rows.length === 1 && rows[0].printedTax === null && statedTax !== null) {
		rows[0].taxAmount = statedTax;
		rows[0].printedTax = statedTax;
	} else if (
		rows.length === 1 &&
		statedTax !== null &&
		rows[0].printedTax !== null &&
		Math.abs(statedTax - rows[0].printedTax) > tol
	) {
		checks.error(
			CHECK.TAX_MISMATCH,
			`The taxAmount field states ${fmt(statedTax)}, the VAT line ${fmt(rows[0].printedTax)}.`,
			'taxAmount',
		);
	}
	// one document-level allowance: reduces the taxable base of the single rate (BR-S-08)
	if (allowance > 0) {
		if (rows.length !== 1) {
			checks.error(
				CHECK.TAX_MISMATCH,
				`A document-level allowance of ${fmt(allowance)} cannot be split across ${rows.length} tax rates — extract it per rate or as line discounts.`,
				'allowanceAmount',
			);
		} else {
			const row = rows[0];
			if (row.printedNet !== null && Math.abs(row.printedNet - base) > tol) {
				checks.error(
					CHECK.TOTALS_MISMATCH,
					`Net ${fmt(subtotal)} − allowance ${fmt(allowance)} = ${fmt(base)}, the document states ${fmt(row.printedNet)} as taxable base for ${row.taxRate} %.`,
					'taxSummary[0]',
				);
			}
			row.netAmount = base;
			if (row.printedTax === null) row.taxAmount = roundCents((base * row.taxRate) / 100) ?? 0;
		}
	}
	rows.sort((a, b) => b.taxRate - a.taxRate);

	// ---------- recompute ----------
	if (items.length && Math.abs(itemsNet - subtotal) > tol) {
		checks.error(
			CHECK.TOTALS_MISMATCH,
			`Line items add up to ${fmt(itemsNet)} net, the document states ${fmt(subtotal)}.`,
			'subtotal',
		);
	}
	rows.forEach((row, i) => {
		const expected = roundCents((row.netAmount * row.taxRate) / 100) ?? 0;
		if (Math.abs(expected - row.taxAmount) > tol) {
			checks.error(
				CHECK.TAX_MISMATCH,
				`${row.taxRate}% of ${fmt(row.netAmount)} = ${fmt(expected)}, the document states ${fmt(row.taxAmount)}.`,
				`taxSummary[${i}]`,
			);
		}
		const fromItems = itemsByRate.get(row.taxRate);
		if (
			row.printedNet !== null &&
			fromItems !== undefined &&
			!allowance &&
			Math.abs(fromItems - row.printedNet) > tol
		) {
			checks.error(
				CHECK.TAX_MISMATCH,
				`Line items at ${row.taxRate}% add up to ${fmt(fromItems)} net, the document states ${fmt(row.printedNet)} for that rate.`,
				`taxSummary[${i}]`,
			);
		}
	});
	const taxTotal = roundCents(rows.reduce((a, r) => a + r.taxAmount, 0)) ?? 0;
	if (rows.length >= 2 && statedTax !== null && Math.abs(statedTax - taxTotal) > tol) {
		const isOneRow = rows.some((r) => Math.abs(r.taxAmount - statedTax) <= tol);
		if (!isOneRow) {
			checks.error(
				CHECK.TAX_MISMATCH,
				`The tax rows add up to ${fmt(taxTotal)}, the taxAmount field states ${fmt(statedTax)}.`,
				'taxAmount',
			);
		}
	}
	let total = signed(field(fields, 'total', 'grossAmount'));
	if (total === null) total = roundCents(base + taxTotal) ?? 0;
	const sum = roundCents(base + taxTotal) ?? 0;
	if (Math.abs(sum - total) > tol) {
		checks.error(
			CHECK.TOTALS_MISMATCH,
			`Net ${fmt(base)} + VAT ${fmt(taxTotal)} = ${fmt(sum)}, the document states ${fmt(total)}.`,
			'total',
		);
	}

	// ---------- prepaid (BT-113) and amount due (BT-115) ----------
	const prepaidRaw = num(field(fields, 'prepaidAmount'));
	const prepaid = prepaidRaw !== null ? Math.abs(roundCents(prepaidRaw) ?? 0) : null;
	if (prepaid !== null && prepaid > Math.abs(total) + tol) {
		checks.warning(
			CHECK.TOTALS_MISMATCH,
			`Prepaid ${fmt(prepaid)} exceeds the gross total ${fmt(total)} — the amount due is negative.`,
			'prepaidAmount',
		);
	}
	const amountDue = signed(field(fields, 'amountDue'));
	if (amountDue !== null) {
		const expectedDue = roundCents(total - (prepaid ?? 0)) ?? 0;
		if (Math.abs(expectedDue - amountDue) > tol) {
			const hint =
				prepaid && Math.abs(total - amountDue) <= tol
					? ' Does the rule read the amount due as the gross total?'
					: '';
			checks.error(
				CHECK.TOTALS_MISMATCH,
				`Gross ${fmt(total)} − prepaid ${fmt(prepaid ?? 0)} = ${fmt(expectedDue)}, the document states ${fmt(amountDue)} as amount due (BR-CO-16).${hint}`,
				'amountDue',
			);
		}
	}

	// ---------- mandatory fields ----------
	const invoiceNumber = textValue(field(fields, 'invoiceNumber'));
	const issueDate = textValue(field(fields, 'issueDate'));
	if (!invoiceNumber)
		checks.error(CHECK.MISSING_FIELD, 'Document number missing.', 'invoiceNumber');
	if (!issueDate || !ISO_DATE.test(issueDate))
		checks.error(CHECK.MISSING_FIELD, 'Document date missing or unreadable.', 'issueDate');

	let dueDate = textValue(field(fields, 'dueDate'));
	if (!dueDate && issueDate) {
		const dd = new Date(`${issueDate}T00:00:00Z`);
		dd.setUTCDate(dd.getUTCDate() + Math.max(0, d.dueDays));
		dueDate = dd.toISOString().slice(0, 10);
		checks.warning(
			CHECK.DEFAULT_APPLIED,
			`No due date on the document — set to ${dueDate} (issue date + ${d.dueDays} days).`,
			'dueDate',
		);
	}
	let dueDays = 0;
	if (dueDate && issueDate) {
		const days = Math.round(
			(new Date(dueDate).getTime() - new Date(issueDate).getTime()) / 86400000,
		);
		if (days >= 0 && days <= 365) dueDays = days;
	}

	// ---------- references, periods, dates ----------
	const referencedInvoiceNumber = textValue(field(fields, 'referencedInvoiceNumber'));
	const referencedInvoiceDate = textValue(field(fields, 'referencedInvoiceDate'));
	if ((isCreditNote || type === 'correction') && !referencedInvoiceNumber) {
		checks.warning(
			CHECK.REFERENCE_MISSING,
			`${isCreditNote ? 'Credit note' : 'Correction'} without the number of the invoice it refers to (BT-25) — add a referencedInvoiceNumber rule so the receiver can match it.`,
			'referencedInvoiceNumber',
		);
	}

	let servicePeriod: { start: string; end: string } | null = null;
	const spRaw = field(fields, 'servicePeriod');
	const spStart = isRecord(spRaw)
		? textValue(spRaw.start)
		: textValue(field(fields, 'servicePeriodStart'));
	const spEnd = isRecord(spRaw)
		? textValue(spRaw.end)
		: textValue(field(fields, 'servicePeriodEnd'));
	if (spStart && spEnd) {
		if (!ISO_DATE.test(spStart) || !ISO_DATE.test(spEnd)) {
			checks.error(
				CHECK.MISSING_FIELD,
				`Service period unreadable (${spStart} – ${spEnd}).`,
				'servicePeriod',
			);
		} else if (spEnd < spStart) {
			checks.error(
				CHECK.MISSING_FIELD,
				`Service period ends before it starts (${spStart} – ${spEnd}).`,
				'servicePeriod',
			);
		} else {
			servicePeriod = { start: spStart, end: spEnd };
		}
	}
	let deliveryDate = textValue(field(fields, 'deliveryDate'));
	if (deliveryDate && !ISO_DATE.test(deliveryDate)) {
		checks.error(
			CHECK.MISSING_FIELD,
			`Delivery date unreadable (${deliveryDate}).`,
			'deliveryDate',
		);
		deliveryDate = null;
	}

	// A paymentTerms element WITHOUT text violates PEPPOL-EN16931-R008.
	const paymentText = (
		isCreditNote || total < 0 ? d.paymentTermsCreditNote : d.paymentTermsInvoice
	).replace('{dueDate}', dueDate ?? '');

	const currency = (textValue(field(fields, 'currency')) ?? d.currency).toUpperCase();
	const orderNumber = textValue(field(fields, 'orderNumber'));
	const contractNumber = textValue(field(fields, 'contractNumber'));
	const projectNumber = textValue(field(fields, 'projectNumber'));
	const notes = textValue(field(fields, 'notes', 'intro'));
	const allowancePercentage = num(field(fields, 'allowancePercentage'));
	const allowanceReason = textValue(field(fields, 'allowanceReason')) ?? d.allowanceReason;

	const taxSummary = rows.map((r) => ({
		taxRate: r.taxRate,
		taxCategoryCode: categoryOf(r.taxRate),
		netAmount: r.netAmount,
		taxAmount: r.taxAmount,
		...(r.taxRate === 0 ? exemption : {}),
	}));

	const invoice: Record<string, unknown> = {
		type,
		invoiceNumber,
		issueDate,
		dueDate,
		currency,
		seller,
		buyer,
		countrySpecific: {
			countryCode: sellerCountry,
			...(buyerReference ? { buyerReference } : {}),
		},
		items,
		taxSummary,
		subtotal,
		total,
		...(orderNumber ? { orderNumber } : {}),
		...(contractNumber ? { contractNumber } : {}),
		...(projectNumber ? { projectNumber } : {}),
		...(referencedInvoiceNumber ? { referencedInvoiceNumber } : {}),
		...(referencedInvoiceNumber && referencedInvoiceDate ? { referencedInvoiceDate } : {}),
		...(servicePeriod ? { servicePeriod } : {}),
		...(deliveryDate ? { deliveryDate } : {}),
		...(prepaid !== null ? { prepaidAmount: prepaid } : {}),
		...(allowance > 0 && rows.length === 1
			? {
					allowancesCharges: [
						{
							isCharge: false,
							amount: allowance,
							...(allowancePercentage !== null ? { percentage: allowancePercentage } : {}),
							baseAmount: subtotal,
							reason: allowanceReason,
							taxRate: rows[0].taxRate,
							taxCategoryCode: categoryOf(rows[0].taxRate),
						},
					],
				}
			: {}),
		...(notes ? { notes } : {}),
		// BR-DE-1: bankAccount alone is not enough, paymentMethods[] is required as well
		...(seller.bankAccount
			? { paymentMethods: [{ type: 'bank_transfer', details: d.paymentMethodDetails }] }
			: {}),
		paymentTerms: { dueDays, description: paymentText },
	};

	return {
		invoice,
		checks: checks.list,
		ok: checks.ok,
		documentType: type,
		customerFound,
		buyerKey: key || null,
		recipient: textValue(customer?.email)?.toLowerCase() ?? null,
	};
}
