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
 */
import { CHECK, Checks, type Check } from './checks';
import type { ExtractedItem } from './extract';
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
};

export interface AssembleInput {
	fields: Record<string, unknown>;
	/** `auto` (default) reads `fields.documentType`, falls back to the sign of the total. */
	documentType?: 'auto' | 'invoice' | 'credit_note';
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
	documentType: 'invoice' | 'credit_note';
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

const taxCategory = (rate: number): 'S' | 'Z' => (Number(rate) > 0 ? 'S' : 'Z');

function num(v: unknown): number | null {
	if (v === null || v === undefined || v === '') return null;
	const n = typeof v === 'number' ? v : Number(v);
	return Number.isFinite(n) ? n : null;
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

export function assembleInvoice(input: AssembleInput): AssembleResult {
	const d = { ...DEFAULTS, ...(input.defaults ?? {}) };
	const fields = input.fields ?? {};
	const checks = new Checks();

	// ---------- document type ----------
	const total0 = num(field(fields, 'total'));
	const declaredType = field<string>(fields, 'documentType');
	let isCreditNote: boolean;
	if (input.documentType === 'invoice' || input.documentType === 'credit_note') {
		isCreditNote = input.documentType === 'credit_note';
	} else {
		isCreditNote = declaredType === 'credit_note' || (total0 !== null && total0 < 0);
		if (declaredType === 'invoice' && total0 !== null && total0 < 0) {
			checks.warning(
				CHECK.DOCUMENT_TYPE_AMBIGUOUS,
				`The document reads as an invoice but its total is negative (${total0}); treated as credit note.`,
				'documentType',
			);
		}
	}
	// EN 16931: credit notes carry POSITIVE amounts, the document type carries the sign (BR-27).
	const sign = isCreditNote ? -1 : 1;
	const amount = (v: unknown): number | null => {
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

	// ---------- line items ----------
	const docTaxRate = num(field(fields, 'taxRate'));
	const rawItems = (field<ExtractedItem[]>(fields, 'items') ?? []).filter(
		(p) => p && typeof p === 'object',
	);
	const items = rawItems.map((p, i) => {
		const qty = Math.abs(num(p.quantity) ?? 1) || 1;
		const rate = num(p.taxRate) ?? docTaxRate ?? d.taxRate;
		const net = amount(p.netAmount) ?? 0;
		const tax = roundCents((net * rate) / 100) ?? 0;
		return {
			position: p.position ?? i + 1,
			description: textValue(p.description) ?? `Item ${i + 1}`,
			quantity: qty,
			unit: textValue(p.unit) ?? d.unit,
			unitPrice: Math.abs(roundCents(net / qty) ?? 0),
			netAmount: net,
			taxRate: rate,
			taxCategoryCode: taxCategory(rate),
			taxAmount: tax,
			grossAmount: roundCents(net + tax) ?? 0,
		};
	});

	// ---------- totals ----------
	const itemsNet = roundCents(items.reduce((a, p) => a + p.netAmount, 0)) ?? 0;
	let subtotal = amount(field(fields, 'subtotal', 'netAmount'));
	let taxTotal = amount(field(fields, 'taxAmount', 'totalTax'));
	let total = amount(field(fields, 'total', 'grossAmount'));
	if (subtotal === null) subtotal = itemsNet;
	if (taxTotal === null) taxTotal = roundCents(items.reduce((a, p) => a + p.taxAmount, 0)) ?? 0;
	if (total === null) total = roundCents(subtotal + taxTotal) ?? 0;

	const perRate = new Map<
		number,
		{ taxRate: number; taxCategoryCode: 'S' | 'Z'; netAmount: number; taxAmount: number }
	>();
	for (const p of items) {
		const e = perRate.get(p.taxRate) ?? {
			taxRate: p.taxRate,
			taxCategoryCode: taxCategory(p.taxRate),
			netAmount: 0,
			taxAmount: 0,
		};
		e.netAmount = roundCents(e.netAmount + p.netAmount) ?? 0;
		e.taxAmount = roundCents(e.taxAmount + p.taxAmount) ?? 0;
		perRate.set(p.taxRate, e);
	}
	let taxSummary = [...perRate.values()].sort((a, b) => b.taxRate - a.taxRate);
	if (!taxSummary.length) {
		const rate = docTaxRate ?? d.taxRate;
		taxSummary = [
			{
				taxRate: rate,
				taxCategoryCode: taxCategory(rate),
				netAmount: subtotal,
				taxAmount: taxTotal,
			},
		];
		checks.warning(
			CHECK.DEFAULT_APPLIED,
			`No line items — one tax summary row at ${rate}% over the stated totals.`,
			'taxSummary',
		);
	}

	// ---------- recompute ----------
	if (items.length && Math.abs(itemsNet - subtotal) > d.tolerance) {
		checks.error(
			CHECK.TOTALS_MISMATCH,
			`Line items add up to ${itemsNet.toFixed(2)} net, the document states ${subtotal.toFixed(2)}.`,
			'subtotal',
		);
	}
	const sum = roundCents(subtotal + taxTotal) ?? 0;
	if (Math.abs(sum - total) > d.tolerance) {
		checks.error(
			CHECK.TOTALS_MISMATCH,
			`Net ${subtotal.toFixed(2)} + VAT ${taxTotal.toFixed(2)} = ${sum.toFixed(2)}, the document states ${total.toFixed(2)}.`,
			'total',
		);
	}
	if (taxSummary.length === 1) {
		const expectedTax = roundCents((subtotal * taxSummary[0].taxRate) / 100) ?? 0;
		if (Math.abs(expectedTax - taxTotal) > d.tolerance) {
			checks.error(
				CHECK.TAX_MISMATCH,
				`${taxSummary[0].taxRate}% of ${subtotal.toFixed(2)} = ${expectedTax.toFixed(2)}, the document states ${taxTotal.toFixed(2)}.`,
				'taxAmount',
			);
		}
	}

	// ---------- mandatory fields ----------
	const invoiceNumber = textValue(field(fields, 'invoiceNumber'));
	const issueDate = textValue(field(fields, 'issueDate'));
	if (!invoiceNumber)
		checks.error(CHECK.MISSING_FIELD, 'Document number missing.', 'invoiceNumber');
	if (!issueDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate))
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

	// A paymentTerms element WITHOUT text violates PEPPOL-EN16931-R008.
	const paymentText = (isCreditNote ? d.paymentTermsCreditNote : d.paymentTermsInvoice).replace(
		'{dueDate}',
		dueDate ?? '',
	);

	const currency = (textValue(field(fields, 'currency')) ?? d.currency).toUpperCase();
	const orderNumber = textValue(field(fields, 'orderNumber'));
	const notes = textValue(field(fields, 'notes', 'intro'));

	const invoice: Record<string, unknown> = {
		type: isCreditNote ? 'credit_note' : 'invoice',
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
		documentType: isCreditNote ? 'credit_note' : 'invoice',
		customerFound,
		buyerKey: key || null,
		recipient: textValue(customer?.email)?.toLowerCase() ?? null,
	};
}
