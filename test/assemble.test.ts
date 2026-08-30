import { assembleInvoice, customerKey } from '../shared/assemble';
import { CHECK } from '../shared/checks';
import { extractDocuments } from '../shared/extract';
import { getPreset } from '../shared/presets';
import { compileRules } from '../shared/rules';
import { CREDIT_NOTE_TEXT, CUSTOMERS, INVOICE_TEXT, SELLER } from './fixtures/texts';

const invoiceFields = () =>
	extractDocuments([INVOICE_TEXT], compileRules(getPreset('generic-invoice-de')))[0].fields;
const creditFields = () =>
	extractDocuments([CREDIT_NOTE_TEXT], compileRules(getPreset('generic-credit-note-de')))[0].fields;
const codes = (r: ReturnType<typeof assembleInvoice>) => r.checks.map((c) => c.code);

describe('assemble — invoice', () => {
	const r = assembleInvoice({ fields: invoiceFields(), seller: SELLER, customers: CUSTOMERS });

	it('is ok and builds the EN 16931 object the API expects', () => {
		expect(r.ok).toBe(true);
		expect(r.checks).toEqual([]);
		expect(r.customerFound).toBe(true);
		expect(r.recipient).toBe('accounts-payable@example.org');
		expect(r.invoice).toMatchObject({
			type: 'invoice',
			invoiceNumber: 'RE-2026-0042',
			issueDate: '2026-07-14',
			dueDate: '2026-08-13',
			currency: 'EUR',
			subtotal: 2050,
			total: 2439.5,
			orderNumber: 'PO-4711',
			notes: 'Leistungszeitraum: Juli 2026',
			countrySpecific: { countryCode: 'DE', buyerReference: '991-12345-67' },
			paymentTerms: { dueDays: 30, description: 'Payable by 2026-08-13 without deduction.' },
			paymentMethods: [
				{ type: 'bank_transfer', details: 'SEPA credit transfer to the account stated' },
			],
			taxSummary: [{ taxRate: 19, taxCategoryCode: 'S', netAmount: 2050, taxAmount: 389.5 }],
		});
		const seller = r.invoice.seller as Record<string, unknown>;
		expect(seller.bankAccount).toEqual({
			iban: 'DE02120300000000202051',
			bic: 'BYLADEM1001',
			bankName: 'Deutsche Kreditbank',
		});
		const buyer = r.invoice.buyer as Record<string, unknown>;
		expect(buyer).toMatchObject({
			name: 'Beispiel Kunde AG',
			street: 'Beispielweg 5',
			postalCode: '54321',
			city: 'Beispielstadt',
			countryCode: 'DE',
			email: 'accounts-payable@example.org',
		});
		const items = r.invoice.items as Array<Record<string, unknown>>;
		expect(items.map((i) => [i.netAmount, i.taxAmount, i.grossAmount, i.taxCategoryCode])).toEqual([
			[1500, 285, 1785, 'S'],
			[250, 47.5, 297.5, 'S'],
			[300, 57, 357, 'S'],
		]);
	});

	it('tolerates one cent, not five', () => {
		const ok = assembleInvoice({
			fields: { ...invoiceFields(), subtotal: 2050.01 },
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(codes(ok)).not.toContain(CHECK.TOTALS_MISMATCH);
		const bad = assembleInvoice({
			fields: { ...invoiceFields(), subtotal: 2050.05 },
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(codes(bad)).toContain(CHECK.TOTALS_MISMATCH);
		expect(bad.ok).toBe(false);
	});

	it('reports tax that does not fit the rate', () => {
		const r2 = assembleInvoice({
			fields: {
				...invoiceFields(),
				taxAmount: 300,
				taxBreakdown: [{ taxRate: 19, netAmount: null, taxAmount: 300 }],
			},
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(codes(r2)).toEqual(expect.arrayContaining([CHECK.TOTALS_MISMATCH, CHECK.TAX_MISMATCH]));
	});

	it("flags a document whose VAT ID is not the seller's", () => {
		const r2 = assembleInvoice({
			fields: invoiceFields(),
			seller: { ...SELLER, vatId: 'DE999999999' },
			customers: CUSTOMERS,
		});
		expect(codes(r2)).toContain(CHECK.SELLER_VATID_MISMATCH);
	});

	it('reports an unknown buyer and the missing buyer reference', () => {
		const r2 = assembleInvoice({ fields: invoiceFields(), seller: SELLER, customers: {} });
		expect(codes(r2)).toEqual(
			expect.arrayContaining([CHECK.BUYER_UNKNOWN, CHECK.BUYER_REFERENCE_MISSING]),
		);
		expect(r2.customerFound).toBe(false);
		expect(r2.buyerKey).toBe('beispiel kunde ag');
		const relaxed = assembleInvoice({
			fields: invoiceFields(),
			seller: SELLER,
			customers: {},
			defaults: { requireBuyerReference: false },
		});
		expect(codes(relaxed)).not.toContain(CHECK.BUYER_REFERENCE_MISSING);
	});

	it('accepts a buyer object directly', () => {
		const r2 = assembleInvoice({
			fields: invoiceFields(),
			seller: SELLER,
			buyer: { email: 'ap@example.org', buyerReference: 'REF-1' },
		});
		expect(r2.ok).toBe(true);
		expect((r2.invoice.countrySpecific as Record<string, unknown>).buyerReference).toBe('REF-1');
		expect((r2.invoice.buyer as Record<string, unknown>).name).toBe('Beispiel Kunde AG');
	});

	it('reports missing mandatory fields and incomplete seller data', () => {
		const r2 = assembleInvoice({
			fields: { ...invoiceFields(), issueDate: null, invoiceNumber: null },
			seller: { name: 'X' },
			customers: CUSTOMERS,
		});
		expect(codes(r2).filter((c) => c === CHECK.MISSING_FIELD)).toHaveLength(2);
		expect(codes(r2)).toContain(CHECK.SELLER_INCOMPLETE);
		expect(r2.checks.find((c) => c.field === 'seller.bankAccount')?.message).toMatch(/BR-DE-1/);
		expect(r2.checks.find((c) => c.field === 'seller.contact')?.message).toMatch(/BR-DE-2/);
	});

	it('defaults the due date and never leaves payment terms empty', () => {
		const r2 = assembleInvoice({
			fields: { ...invoiceFields(), dueDate: null },
			seller: SELLER,
			customers: CUSTOMERS,
			defaults: { dueDays: 14 },
		});
		expect(r2.invoice.dueDate).toBe('2026-07-28');
		expect(r2.invoice.paymentTerms).toEqual({
			dueDays: 14,
			description: 'Payable by 2026-07-28 without deduction.',
		});
		expect(codes(r2)).toContain(CHECK.DEFAULT_APPLIED);
		expect(r2.ok).toBe(true);
	});
});

describe('assemble — credit note', () => {
	const r = assembleInvoice({
		fields: creditFields(),
		seller: { ...SELLER, name: 'Energie Muster GmbH' },
		customers: CUSTOMERS,
	});

	it('carries positive amounts, the type carries the sign (BR-27)', () => {
		expect(r.ok).toBe(true);
		expect(r.documentType).toBe('credit_note');
		expect(r.invoice).toMatchObject({
			type: 'credit_note',
			subtotal: 1991.11,
			total: 2130.49,
			invoiceNumber: 'GS-2026-0007',
			orderNumber: 'V-2026-11',
		});
		const [item] = r.invoice.items as Array<Record<string, unknown>>;
		expect(item).toMatchObject({
			netAmount: 1991.11,
			unitPrice: 1991.11,
			taxRate: 7,
			taxAmount: 139.38,
			grossAmount: 2130.49,
		});
		expect(r.invoice.taxSummary).toEqual([
			{ taxRate: 7, taxCategoryCode: 'S', netAmount: 1991.11, taxAmount: 139.38 },
		]);
		expect((r.invoice.paymentTerms as Record<string, unknown>).description).toMatch(
			/credit note number/,
		);
	});

	it('warns when an invoice carries a negative total and treats it as credit note', () => {
		const r2 = assembleInvoice({
			fields: { ...creditFields(), documentType: 'invoice' },
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(codes(r2)).toContain(CHECK.DOCUMENT_TYPE_AMBIGUOUS);
		expect(r2.invoice.type).toBe('credit_note');
		const forced = assembleInvoice({
			fields: creditFields(),
			documentType: 'invoice',
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(forced.invoice.type).toBe('invoice');
	});
});

describe('customerKey', () => {
	it('lower-cases and collapses whitespace', () => {
		expect(customerKey('  Beispiel   Kunde\tAG ')).toBe('beispiel kunde ag');
	});
});
