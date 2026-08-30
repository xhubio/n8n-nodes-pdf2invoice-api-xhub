"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerKey = exports.DEFAULTS = void 0;
exports.assembleInvoice = assembleInvoice;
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
const checks_1 = require("./checks");
const document_types_1 = require("./document-types");
const transforms_de_1 = require("./transforms-de");
exports.DEFAULTS = {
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
/** buyer name → customer table key (lower-case, single spaces) */
const customerKey = (name) => String(name ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
exports.customerKey = customerKey;
const TAX_CATEGORY_CODES = ['S', 'Z', 'E', 'AE', 'K', 'G', 'O', 'L', 'M'];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function num(v) {
    if (v === null || v === undefined || v === '')
        return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
}
function isRecord(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
}
/** Field aliases: the names Template 06's Read Document used. */
function field(fields, ...names) {
    for (const n of names) {
        const v = fields[n];
        if (v !== undefined && v !== null && v !== '')
            return v;
    }
    return null;
}
function buyerAddressOf(fields, defaultCountry) {
    const raw = field(fields, 'buyerAddress', 'buyerLines');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const a = raw;
        return {
            name: (0, transforms_de_1.textValue)(a.name),
            street: (0, transforms_de_1.textValue)(a.street),
            postalCode: (0, transforms_de_1.textValue)(a.postalCode),
            city: (0, transforms_de_1.textValue)(a.city),
            countryCode: (0, transforms_de_1.textValue)(a.countryCode) ?? defaultCountry,
        };
    }
    return (0, transforms_de_1.addressFromLines)(raw ?? [], defaultCountry);
}
const fmt = (n) => n.toFixed(2);
function assembleInvoice(input) {
    const d = { ...exports.DEFAULTS, ...(input.defaults ?? {}) };
    const fields = input.fields ?? {};
    const checks = new checks_1.Checks();
    const tol = d.tolerance;
    // ---------- raw amounts ----------
    const rawItems = (field(fields, 'items') ?? []).filter((p) => p && typeof p === 'object');
    const rawBreakdown = (field(fields, 'taxBreakdown') ?? []).filter((b) => isRecord(b) && num(b.taxRate) !== null && num(b.taxAmount) !== null);
    const printedTotal = num(field(fields, 'total', 'grossAmount')) ??
        num(field(fields, 'subtotal', 'netAmount')) ??
        (rawItems.length ? rawItems.reduce((a, p) => a + (num(p.netAmount) ?? 0), 0) : null);
    // ---------- document type ----------
    let type;
    if (input.documentType && input.documentType !== 'auto') {
        type = input.documentType;
    }
    else {
        const declared = field(fields, 'documentType');
        if (declared !== null && !(0, document_types_1.isDocumentType)(declared)) {
            checks.warning(checks_1.CHECK.DOCUMENT_TYPE_AMBIGUOUS, `Unknown document type "${declared}" in the fields — resolved from the amounts instead.`, 'documentType');
        }
        if ((0, document_types_1.isDocumentType)(declared)) {
            type = declared;
            if (declared === 'invoice' && printedTotal !== null && printedTotal < 0) {
                type = 'credit_note';
                checks.warning(checks_1.CHECK.DOCUMENT_TYPE_AMBIGUOUS, `The document reads as an invoice but its total is negative (${printedTotal}); treated as credit note.`, 'documentType');
            }
        }
        else {
            type = printedTotal !== null && printedTotal < 0 ? 'credit_note' : 'invoice';
        }
    }
    const isCreditNote = type === 'credit_note';
    if (type === 'correction' && printedTotal !== null && printedTotal < 0) {
        checks.warning(checks_1.CHECK.DOCUMENT_TYPE_AMBIGUOUS, `A correction (384) with a negative total (${printedTotal}) — amounts are kept as printed. A reversal is usually a credit note (381): set Document Type to Credit Note if so.`, 'documentType');
    }
    // EN 16931: a credit note carries POSITIVE amounts, the type carries the sign (BR-27).
    // One sign for the whole document — a credit note printed positive stays positive,
    // a re-charged line inside a negative credit note becomes a negative-quantity line.
    const sign = isCreditNote && printedTotal !== null && printedTotal < 0 ? -1 : 1;
    const signed = (v) => {
        const n = num(v);
        return n === null ? null : (0, transforms_de_1.roundCents)(n * sign);
    };
    // ---------- seller ----------
    const s = input.seller ?? {};
    const sellerCountry = ((0, transforms_de_1.textValue)(s.countryCode) ?? d.countryCode).toUpperCase();
    const sellerVat = (0, transforms_de_1.normalizeVatId)(s.vatId);
    const iban = (0, transforms_de_1.normalizeIban)(s.bankAccount?.iban);
    const seller = {
        name: (0, transforms_de_1.textValue)(s.name),
        street: (0, transforms_de_1.textValue)(s.street),
        postalCode: (0, transforms_de_1.textValue)(s.postalCode),
        city: (0, transforms_de_1.textValue)(s.city),
        countryCode: sellerCountry,
        ...(sellerVat ? { vatId: sellerVat } : {}),
        ...((0, transforms_de_1.textValue)(s.taxId) ? { taxId: (0, transforms_de_1.textValue)(s.taxId) } : {}),
        ...((0, transforms_de_1.textValue)(s.email) ? { email: (0, transforms_de_1.textValue)(s.email).toLowerCase() } : {}),
        ...(s.contact &&
            ((0, transforms_de_1.textValue)(s.contact.name) || (0, transforms_de_1.textValue)(s.contact.phone) || (0, transforms_de_1.textValue)(s.contact.email))
            ? {
                contact: {
                    ...((0, transforms_de_1.textValue)(s.contact.name) ? { name: (0, transforms_de_1.textValue)(s.contact.name) } : {}),
                    ...((0, transforms_de_1.textValue)(s.contact.phone) ? { phone: (0, transforms_de_1.textValue)(s.contact.phone) } : {}),
                    ...((0, transforms_de_1.textValue)(s.contact.email) ? { email: (0, transforms_de_1.textValue)(s.contact.email) } : {}),
                },
            }
            : {}),
        ...(iban
            ? {
                bankAccount: {
                    iban,
                    ...((0, transforms_de_1.textValue)(s.bankAccount?.bic)
                        ? { bic: (0, transforms_de_1.textValue)(s.bankAccount?.bic).toUpperCase() }
                        : {}),
                    ...((0, transforms_de_1.textValue)(s.bankAccount?.bankName)
                        ? { bankName: (0, transforms_de_1.textValue)(s.bankAccount?.bankName) }
                        : {}),
                },
            }
            : {}),
    };
    for (const k of ['name', 'street', 'postalCode', 'city']) {
        if (!seller[k])
            checks.error(checks_1.CHECK.SELLER_INCOMPLETE, `Seller ${k} missing.`, `seller.${k}`);
    }
    if (!sellerVat)
        checks.error(checks_1.CHECK.SELLER_INCOMPLETE, 'Seller VAT ID missing or malformed.', 'seller.vatId');
    if (!iban) {
        checks.error(checks_1.CHECK.SELLER_INCOMPLETE, 'Seller bank account missing — BR-DE-1 requires payment details (BG-16).', 'seller.bankAccount');
    }
    if (!seller.contact) {
        checks.error(checks_1.CHECK.SELLER_INCOMPLETE, 'Seller contact person missing — BR-DE-2.', 'seller.contact');
    }
    // A different VAT ID on the document than in the seller data means the document
    // landed in the wrong pipeline. That is not a rounding error.
    const vatOnDoc = (0, transforms_de_1.normalizeVatId)(field(fields, 'sellerVatId', 'vatIdOnDocument'));
    if (vatOnDoc && sellerVat && vatOnDoc !== sellerVat) {
        checks.error(checks_1.CHECK.SELLER_VATID_MISMATCH, `The document carries VAT ID ${vatOnDoc}, the seller is registered with ${sellerVat}. The document probably belongs to another department or mailbox.`, 'sellerVatId');
    }
    // ---------- buyer ----------
    const fromDoc = buyerAddressOf(fields, sellerCountry);
    const key = (0, exports.customerKey)(fromDoc.name);
    let customer = input.buyer ?? null;
    let customerFound = Boolean(input.buyer);
    if (!customer && input.customers) {
        customer = (key && input.customers[key]) || null;
        customerFound = customer !== null;
        if (!customer) {
            checks.error(checks_1.CHECK.BUYER_UNKNOWN, `"${fromDoc.name ?? '(no name in the address block)'}" is not in the customer table (key "${key}"). Without an entry there is no e-mail address and no buyer reference.`, 'buyer');
        }
    }
    const buyerVat = (0, transforms_de_1.normalizeVatId)(customer?.vatId);
    const buyer = {
        name: (0, transforms_de_1.textValue)(customer?.name) ?? fromDoc.name,
        street: (0, transforms_de_1.textValue)(customer?.street) ?? fromDoc.street,
        postalCode: (0, transforms_de_1.textValue)(customer?.postalCode) ?? fromDoc.postalCode,
        city: (0, transforms_de_1.textValue)(customer?.city) ?? fromDoc.city,
        countryCode: ((0, transforms_de_1.textValue)(customer?.countryCode) ??
            fromDoc.countryCode ??
            sellerCountry).toUpperCase(),
        ...(buyerVat ? { vatId: buyerVat } : {}),
        ...((0, transforms_de_1.textValue)(customer?.email) ? { email: (0, transforms_de_1.textValue)(customer?.email).toLowerCase() } : {}),
    };
    if (!buyer.name)
        checks.error(checks_1.CHECK.BUYER_ADDRESS_INCOMPLETE, 'The address block has no recipient name.', 'buyer.name');
    if (!buyer.street || !buyer.postalCode || !buyer.city) {
        checks.error(checks_1.CHECK.BUYER_ADDRESS_INCOMPLETE, `Recipient address incomplete: ${JSON.stringify(field(fields, 'buyerAddress', 'buyerLines') ?? [])}`, 'buyer');
    }
    const buyerReference = (0, transforms_de_1.textValue)(customer?.leitwegId) ??
        (0, transforms_de_1.textValue)(customer?.buyerReference) ??
        (0, transforms_de_1.textValue)(field(fields, 'buyerReference'));
    if (!buyerReference && d.requireBuyerReference) {
        checks.error(checks_1.CHECK.BUYER_REFERENCE_MISSING, 'Buyer reference / Leitweg-ID missing (BT-10, BR-DE-15) — add it to the customer table or the document.', 'countrySpecific.buyerReference');
    }
    // ---------- tax category for 0 % rows ----------
    const zeroCategory = (() => {
        const c = (0, transforms_de_1.textValue)(field(fields, 'taxCategoryCode'))?.toUpperCase() ?? null;
        return c && TAX_CATEGORY_CODES.includes(c) && c !== 'S' ? c : 'Z';
    })();
    const categoryOf = (rate) => (rate > 0 ? 'S' : zeroCategory);
    const exemption = {
        ...((0, transforms_de_1.textValue)(field(fields, 'taxExemptionReason'))
            ? { exemptionReason: (0, transforms_de_1.textValue)(field(fields, 'taxExemptionReason')) }
            : {}),
        ...((0, transforms_de_1.textValue)(field(fields, 'taxExemptionReasonCode'))
            ? { exemptionReasonCode: (0, transforms_de_1.textValue)(field(fields, 'taxExemptionReasonCode')) }
            : {}),
    };
    if (zeroCategory === 'AE' && !buyerVat) {
        checks.error(checks_1.CHECK.BUYER_ADDRESS_INCOMPLETE, 'Reverse charge (tax category AE) needs the buyer VAT ID — add vatId to the customer table.', 'buyer.vatId');
    }
    // ---------- printed tax breakdown, merged per rate ----------
    const printedRows = new Map();
    for (const b of rawBreakdown) {
        const rate = num(b.taxRate);
        const tax = signed(b.taxAmount);
        const net = signed(b.netAmount);
        const e = printedRows.get(rate);
        if (!e) {
            printedRows.set(rate, { taxRate: rate, net, tax });
        }
        else {
            e.tax = (0, transforms_de_1.roundCents)(e.tax + tax) ?? e.tax;
            e.net = e.net !== null && net !== null ? (0, transforms_de_1.roundCents)(e.net + net) : null;
        }
    }
    const printedRates = [...printedRows.keys()];
    const docTaxRate = num(field(fields, 'taxRate'));
    const singleRate = printedRates.length === 1 ? printedRates[0] : null;
    // ---------- line items ----------
    const withoutRate = [];
    const items = rawItems.map((p, i) => {
        const position = (num(p.position) ?? 0) > 0 ? num(p.position) : i + 1;
        const net = signed(p.netAmount) ?? 0;
        const qtyAbs = Math.abs(num(p.quantity) ?? 1) || 1;
        let rate = num(p.taxRate);
        if (rate === null) {
            if (printedRates.length >= 2) {
                withoutRate.push(position);
                rate = d.taxRate;
            }
            else {
                rate = singleRate ?? docTaxRate ?? d.taxRate;
            }
        }
        const tax = (0, transforms_de_1.roundCents)((net * rate) / 100) ?? 0;
        return {
            position,
            description: (0, transforms_de_1.textValue)(p.description) ?? `Item ${i + 1}`,
            // a negative line keeps a positive unit price (BR-27); the quantity carries the sign
            quantity: net < 0 ? -qtyAbs : qtyAbs,
            unit: (0, transforms_de_1.textValue)(p.unit) ?? d.unit,
            unitPrice: Math.abs((0, transforms_de_1.roundCents)(net / qtyAbs) ?? 0),
            netAmount: net,
            taxRate: rate,
            taxCategoryCode: categoryOf(rate),
            taxAmount: tax,
            grossAmount: (0, transforms_de_1.roundCents)(net + tax) ?? 0,
        };
    });
    if (withoutRate.length) {
        checks.error(checks_1.CHECK.TAX_MISMATCH, `Line item(s) ${withoutRate.join(', ')} carry no tax rate while the document prints ${printedRates.length} rates (${printedRates.join(' %, ')} %) — add a (?<taxRate>…) group to items.line so every line names its rate.`, 'items');
    }
    const itemsByRate = new Map();
    for (const p of items) {
        itemsByRate.set(p.taxRate, (0, transforms_de_1.roundCents)((itemsByRate.get(p.taxRate) ?? 0) + p.netAmount) ?? 0);
    }
    // ---------- totals: BT-106 (line sum), allowance, BT-109 (taxable base) ----------
    const itemsNet = (0, transforms_de_1.roundCents)(items.reduce((a, p) => a + p.netAmount, 0)) ?? 0;
    const allowanceRaw = num(field(fields, 'allowanceAmount'));
    const allowance = allowanceRaw !== null ? Math.abs((0, transforms_de_1.roundCents)(allowanceRaw) ?? 0) : 0;
    // BT-109 as printed — "Nettobetrag" below an allowance line is the base, not the line sum
    const taxable = signed(field(fields, 'taxableAmount'));
    let subtotal = signed(field(fields, 'subtotal', 'netAmount'));
    if (subtotal === null) {
        subtotal = items.length || taxable === null ? itemsNet : ((0, transforms_de_1.roundCents)(taxable + allowance) ?? 0);
    }
    const base = (0, transforms_de_1.roundCents)(subtotal - allowance) ?? 0;
    if (taxable !== null && Math.abs(base - taxable) > tol) {
        checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Net ${fmt(subtotal)} − allowance ${fmt(allowance)} = ${fmt(base)}, the document states ${fmt(taxable)} as taxable amount.`, 'taxableAmount');
    }
    // the scalar taxAmount field is the printed tax of a single-rate document; with two
    // rates it holds the first VAT line only (occurrence: first) and is not used
    const statedTax = signed(field(fields, 'taxAmount', 'totalTax'));
    // ---------- tax summary rows ----------
    let rows = [];
    if (printedRows.size) {
        for (const pr of printedRows.values()) {
            let net = pr.net;
            if (net === null) {
                const fromItems = itemsByRate.get(pr.taxRate);
                if (fromItems !== undefined)
                    net = fromItems;
                else if (printedRows.size === 1)
                    net = base;
            }
            if (net === null) {
                checks.error(checks_1.CHECK.TAX_MISMATCH, `No net base for the ${pr.taxRate} % row — neither printed nor derivable from line items.`, 'taxSummary');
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
    }
    else if (items.length) {
        for (const [rate, net] of itemsByRate) {
            rows.push({
                taxRate: rate,
                netAmount: net,
                taxAmount: (0, transforms_de_1.roundCents)((net * rate) / 100) ?? 0,
                printedNet: null,
                printedTax: null,
            });
        }
    }
    else {
        const rate = docTaxRate ?? d.taxRate;
        rows = [
            {
                taxRate: rate,
                netAmount: base,
                taxAmount: statedTax ?? (0, transforms_de_1.roundCents)((base * rate) / 100) ?? 0,
                printedNet: null,
                printedTax: statedTax,
            },
        ];
        checks.warning(checks_1.CHECK.DEFAULT_APPLIED, `No line items — one tax summary row at ${rate}% over the stated totals.`, 'taxSummary');
    }
    // a single-rate document with a printed tax total: that is the row's printed tax
    if (rows.length === 1 && rows[0].printedTax === null && statedTax !== null) {
        rows[0].taxAmount = statedTax;
        rows[0].printedTax = statedTax;
    }
    else if (rows.length === 1 &&
        statedTax !== null &&
        rows[0].printedTax !== null &&
        Math.abs(statedTax - rows[0].printedTax) > tol) {
        checks.error(checks_1.CHECK.TAX_MISMATCH, `The taxAmount field states ${fmt(statedTax)}, the VAT line ${fmt(rows[0].printedTax)}.`, 'taxAmount');
    }
    // one document-level allowance: reduces the taxable base of the single rate (BR-S-08)
    if (allowance > 0) {
        if (rows.length !== 1) {
            checks.error(checks_1.CHECK.TAX_MISMATCH, `A document-level allowance of ${fmt(allowance)} cannot be split across ${rows.length} tax rates — extract it per rate or as line discounts.`, 'allowanceAmount');
        }
        else {
            const row = rows[0];
            if (row.printedNet !== null && Math.abs(row.printedNet - base) > tol) {
                checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Net ${fmt(subtotal)} − allowance ${fmt(allowance)} = ${fmt(base)}, the document states ${fmt(row.printedNet)} as taxable base for ${row.taxRate} %.`, 'taxSummary[0]');
            }
            row.netAmount = base;
            if (row.printedTax === null)
                row.taxAmount = (0, transforms_de_1.roundCents)((base * row.taxRate) / 100) ?? 0;
        }
    }
    rows.sort((a, b) => b.taxRate - a.taxRate);
    // ---------- recompute ----------
    if (items.length && Math.abs(itemsNet - subtotal) > tol) {
        checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Line items add up to ${fmt(itemsNet)} net, the document states ${fmt(subtotal)}.`, 'subtotal');
    }
    rows.forEach((row, i) => {
        const expected = (0, transforms_de_1.roundCents)((row.netAmount * row.taxRate) / 100) ?? 0;
        if (Math.abs(expected - row.taxAmount) > tol) {
            checks.error(checks_1.CHECK.TAX_MISMATCH, `${row.taxRate}% of ${fmt(row.netAmount)} = ${fmt(expected)}, the document states ${fmt(row.taxAmount)}.`, `taxSummary[${i}]`);
        }
        const fromItems = itemsByRate.get(row.taxRate);
        if (row.printedNet !== null &&
            fromItems !== undefined &&
            !allowance &&
            Math.abs(fromItems - row.printedNet) > tol) {
            checks.error(checks_1.CHECK.TAX_MISMATCH, `Line items at ${row.taxRate}% add up to ${fmt(fromItems)} net, the document states ${fmt(row.printedNet)} for that rate.`, `taxSummary[${i}]`);
        }
    });
    const taxTotal = (0, transforms_de_1.roundCents)(rows.reduce((a, r) => a + r.taxAmount, 0)) ?? 0;
    if (rows.length >= 2 && statedTax !== null && Math.abs(statedTax - taxTotal) > tol) {
        const isOneRow = rows.some((r) => Math.abs(r.taxAmount - statedTax) <= tol);
        if (!isOneRow) {
            checks.error(checks_1.CHECK.TAX_MISMATCH, `The tax rows add up to ${fmt(taxTotal)}, the taxAmount field states ${fmt(statedTax)}.`, 'taxAmount');
        }
    }
    let total = signed(field(fields, 'total', 'grossAmount'));
    if (total === null)
        total = (0, transforms_de_1.roundCents)(base + taxTotal) ?? 0;
    const sum = (0, transforms_de_1.roundCents)(base + taxTotal) ?? 0;
    if (Math.abs(sum - total) > tol) {
        checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Net ${fmt(base)} + VAT ${fmt(taxTotal)} = ${fmt(sum)}, the document states ${fmt(total)}.`, 'total');
    }
    // ---------- prepaid (BT-113) and amount due (BT-115) ----------
    const prepaidRaw = num(field(fields, 'prepaidAmount'));
    const prepaid = prepaidRaw !== null ? Math.abs((0, transforms_de_1.roundCents)(prepaidRaw) ?? 0) : null;
    if (prepaid !== null && prepaid > Math.abs(total) + tol) {
        checks.warning(checks_1.CHECK.TOTALS_MISMATCH, `Prepaid ${fmt(prepaid)} exceeds the gross total ${fmt(total)} — the amount due is negative.`, 'prepaidAmount');
    }
    const amountDue = signed(field(fields, 'amountDue'));
    if (amountDue !== null) {
        const expectedDue = (0, transforms_de_1.roundCents)(total - (prepaid ?? 0)) ?? 0;
        if (Math.abs(expectedDue - amountDue) > tol) {
            const hint = prepaid && Math.abs(total - amountDue) <= tol
                ? ' Does the rule read the amount due as the gross total?'
                : '';
            checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Gross ${fmt(total)} − prepaid ${fmt(prepaid ?? 0)} = ${fmt(expectedDue)}, the document states ${fmt(amountDue)} as amount due (BR-CO-16).${hint}`, 'amountDue');
        }
    }
    // ---------- mandatory fields ----------
    const invoiceNumber = (0, transforms_de_1.textValue)(field(fields, 'invoiceNumber'));
    const issueDate = (0, transforms_de_1.textValue)(field(fields, 'issueDate'));
    if (!invoiceNumber)
        checks.error(checks_1.CHECK.MISSING_FIELD, 'Document number missing.', 'invoiceNumber');
    if (!issueDate || !ISO_DATE.test(issueDate))
        checks.error(checks_1.CHECK.MISSING_FIELD, 'Document date missing or unreadable.', 'issueDate');
    let dueDate = (0, transforms_de_1.textValue)(field(fields, 'dueDate'));
    if (!dueDate && issueDate) {
        const dd = new Date(`${issueDate}T00:00:00Z`);
        dd.setUTCDate(dd.getUTCDate() + Math.max(0, d.dueDays));
        dueDate = dd.toISOString().slice(0, 10);
        checks.warning(checks_1.CHECK.DEFAULT_APPLIED, `No due date on the document — set to ${dueDate} (issue date + ${d.dueDays} days).`, 'dueDate');
    }
    let dueDays = 0;
    if (dueDate && issueDate) {
        const days = Math.round((new Date(dueDate).getTime() - new Date(issueDate).getTime()) / 86400000);
        if (days >= 0 && days <= 365)
            dueDays = days;
    }
    // ---------- references, periods, dates ----------
    const referencedInvoiceNumber = (0, transforms_de_1.textValue)(field(fields, 'referencedInvoiceNumber'));
    const referencedInvoiceDate = (0, transforms_de_1.textValue)(field(fields, 'referencedInvoiceDate'));
    if ((isCreditNote || type === 'correction') && !referencedInvoiceNumber) {
        checks.warning(checks_1.CHECK.REFERENCE_MISSING, `${isCreditNote ? 'Credit note' : 'Correction'} without the number of the invoice it refers to (BT-25) — add a referencedInvoiceNumber rule so the receiver can match it.`, 'referencedInvoiceNumber');
    }
    let servicePeriod = null;
    const spRaw = field(fields, 'servicePeriod');
    const spStart = isRecord(spRaw)
        ? (0, transforms_de_1.textValue)(spRaw.start)
        : (0, transforms_de_1.textValue)(field(fields, 'servicePeriodStart'));
    const spEnd = isRecord(spRaw)
        ? (0, transforms_de_1.textValue)(spRaw.end)
        : (0, transforms_de_1.textValue)(field(fields, 'servicePeriodEnd'));
    if (spStart && spEnd) {
        if (!ISO_DATE.test(spStart) || !ISO_DATE.test(spEnd)) {
            checks.error(checks_1.CHECK.MISSING_FIELD, `Service period unreadable (${spStart} – ${spEnd}).`, 'servicePeriod');
        }
        else if (spEnd < spStart) {
            checks.error(checks_1.CHECK.MISSING_FIELD, `Service period ends before it starts (${spStart} – ${spEnd}).`, 'servicePeriod');
        }
        else {
            servicePeriod = { start: spStart, end: spEnd };
        }
    }
    let deliveryDate = (0, transforms_de_1.textValue)(field(fields, 'deliveryDate'));
    if (deliveryDate && !ISO_DATE.test(deliveryDate)) {
        checks.error(checks_1.CHECK.MISSING_FIELD, `Delivery date unreadable (${deliveryDate}).`, 'deliveryDate');
        deliveryDate = null;
    }
    // A paymentTerms element WITHOUT text violates PEPPOL-EN16931-R008.
    const paymentText = (isCreditNote || total < 0 ? d.paymentTermsCreditNote : d.paymentTermsInvoice).replace('{dueDate}', dueDate ?? '');
    const currency = ((0, transforms_de_1.textValue)(field(fields, 'currency')) ?? d.currency).toUpperCase();
    const orderNumber = (0, transforms_de_1.textValue)(field(fields, 'orderNumber'));
    const contractNumber = (0, transforms_de_1.textValue)(field(fields, 'contractNumber'));
    const projectNumber = (0, transforms_de_1.textValue)(field(fields, 'projectNumber'));
    const notes = (0, transforms_de_1.textValue)(field(fields, 'notes', 'intro'));
    const allowancePercentage = num(field(fields, 'allowancePercentage'));
    const allowanceReason = (0, transforms_de_1.textValue)(field(fields, 'allowanceReason')) ?? d.allowanceReason;
    const taxSummary = rows.map((r) => ({
        taxRate: r.taxRate,
        taxCategoryCode: categoryOf(r.taxRate),
        netAmount: r.netAmount,
        taxAmount: r.taxAmount,
        ...(r.taxRate === 0 ? exemption : {}),
    }));
    const invoice = {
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
        recipient: (0, transforms_de_1.textValue)(customer?.email)?.toLowerCase() ?? null,
    };
}
//# sourceMappingURL=assemble.js.map