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
 */
const checks_1 = require("./checks");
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
};
/** buyer name → customer table key (lower-case, single spaces) */
const customerKey = (name) => String(name ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
exports.customerKey = customerKey;
const taxCategory = (rate) => (Number(rate) > 0 ? 'S' : 'Z');
function num(v) {
    if (v === null || v === undefined || v === '')
        return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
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
function assembleInvoice(input) {
    const d = { ...exports.DEFAULTS, ...(input.defaults ?? {}) };
    const fields = input.fields ?? {};
    const checks = new checks_1.Checks();
    // ---------- document type ----------
    const total0 = num(field(fields, 'total'));
    const declaredType = field(fields, 'documentType');
    let isCreditNote;
    if (input.documentType === 'invoice' || input.documentType === 'credit_note') {
        isCreditNote = input.documentType === 'credit_note';
    }
    else {
        isCreditNote = declaredType === 'credit_note' || (total0 !== null && total0 < 0);
        if (declaredType === 'invoice' && total0 !== null && total0 < 0) {
            checks.warning(checks_1.CHECK.DOCUMENT_TYPE_AMBIGUOUS, `The document reads as an invoice but its total is negative (${total0}); treated as credit note.`, 'documentType');
        }
    }
    // EN 16931: credit notes carry POSITIVE amounts, the document type carries the sign (BR-27).
    const sign = isCreditNote ? -1 : 1;
    const amount = (v) => {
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
    // ---------- line items ----------
    const docTaxRate = num(field(fields, 'taxRate'));
    const rawItems = (field(fields, 'items') ?? []).filter((p) => p && typeof p === 'object');
    const items = rawItems.map((p, i) => {
        const qty = Math.abs(num(p.quantity) ?? 1) || 1;
        const rate = num(p.taxRate) ?? docTaxRate ?? d.taxRate;
        const net = amount(p.netAmount) ?? 0;
        const tax = (0, transforms_de_1.roundCents)((net * rate) / 100) ?? 0;
        return {
            position: p.position ?? i + 1,
            description: (0, transforms_de_1.textValue)(p.description) ?? `Item ${i + 1}`,
            quantity: qty,
            unit: (0, transforms_de_1.textValue)(p.unit) ?? d.unit,
            unitPrice: Math.abs((0, transforms_de_1.roundCents)(net / qty) ?? 0),
            netAmount: net,
            taxRate: rate,
            taxCategoryCode: taxCategory(rate),
            taxAmount: tax,
            grossAmount: (0, transforms_de_1.roundCents)(net + tax) ?? 0,
        };
    });
    // ---------- totals ----------
    const itemsNet = (0, transforms_de_1.roundCents)(items.reduce((a, p) => a + p.netAmount, 0)) ?? 0;
    let subtotal = amount(field(fields, 'subtotal', 'netAmount'));
    let taxTotal = amount(field(fields, 'taxAmount', 'totalTax'));
    let total = amount(field(fields, 'total', 'grossAmount'));
    if (subtotal === null)
        subtotal = itemsNet;
    if (taxTotal === null)
        taxTotal = (0, transforms_de_1.roundCents)(items.reduce((a, p) => a + p.taxAmount, 0)) ?? 0;
    if (total === null)
        total = (0, transforms_de_1.roundCents)(subtotal + taxTotal) ?? 0;
    const perRate = new Map();
    for (const p of items) {
        const e = perRate.get(p.taxRate) ?? {
            taxRate: p.taxRate,
            taxCategoryCode: taxCategory(p.taxRate),
            netAmount: 0,
            taxAmount: 0,
        };
        e.netAmount = (0, transforms_de_1.roundCents)(e.netAmount + p.netAmount) ?? 0;
        e.taxAmount = (0, transforms_de_1.roundCents)(e.taxAmount + p.taxAmount) ?? 0;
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
        checks.warning(checks_1.CHECK.DEFAULT_APPLIED, `No line items — one tax summary row at ${rate}% over the stated totals.`, 'taxSummary');
    }
    // ---------- recompute ----------
    if (items.length && Math.abs(itemsNet - subtotal) > d.tolerance) {
        checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Line items add up to ${itemsNet.toFixed(2)} net, the document states ${subtotal.toFixed(2)}.`, 'subtotal');
    }
    const sum = (0, transforms_de_1.roundCents)(subtotal + taxTotal) ?? 0;
    if (Math.abs(sum - total) > d.tolerance) {
        checks.error(checks_1.CHECK.TOTALS_MISMATCH, `Net ${subtotal.toFixed(2)} + VAT ${taxTotal.toFixed(2)} = ${sum.toFixed(2)}, the document states ${total.toFixed(2)}.`, 'total');
    }
    if (taxSummary.length === 1) {
        const expectedTax = (0, transforms_de_1.roundCents)((subtotal * taxSummary[0].taxRate) / 100) ?? 0;
        if (Math.abs(expectedTax - taxTotal) > d.tolerance) {
            checks.error(checks_1.CHECK.TAX_MISMATCH, `${taxSummary[0].taxRate}% of ${subtotal.toFixed(2)} = ${expectedTax.toFixed(2)}, the document states ${taxTotal.toFixed(2)}.`, 'taxAmount');
        }
    }
    // ---------- mandatory fields ----------
    const invoiceNumber = (0, transforms_de_1.textValue)(field(fields, 'invoiceNumber'));
    const issueDate = (0, transforms_de_1.textValue)(field(fields, 'issueDate'));
    if (!invoiceNumber)
        checks.error(checks_1.CHECK.MISSING_FIELD, 'Document number missing.', 'invoiceNumber');
    if (!issueDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate))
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
    // A paymentTerms element WITHOUT text violates PEPPOL-EN16931-R008.
    const paymentText = (isCreditNote ? d.paymentTermsCreditNote : d.paymentTermsInvoice).replace('{dueDate}', dueDate ?? '');
    const currency = ((0, transforms_de_1.textValue)(field(fields, 'currency')) ?? d.currency).toUpperCase();
    const orderNumber = (0, transforms_de_1.textValue)(field(fields, 'orderNumber'));
    const notes = (0, transforms_de_1.textValue)(field(fields, 'notes', 'intro'));
    const invoice = {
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
        recipient: (0, transforms_de_1.textValue)(customer?.email)?.toLowerCase() ?? null,
    };
}
//# sourceMappingURL=assemble.js.map