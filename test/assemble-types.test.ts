/**
 * Assemble Invoice beyond the plain invoice: document types, one document
 * sign, tax per rate (BR-S-09), document allowance, prepaid amount, references
 * and service period. Fields are given inline — no rule set involved.
 */
import { assembleInvoice, type AssembleInput } from '../shared/assemble';
import { CHECK } from '../shared/checks';
import { CUSTOMERS, SELLER } from './fixtures/texts';

const BUYER = {
	name: 'Beispiel Kunde AG',
	street: 'Beispielweg 5',
	postalCode: '54321',
	city: 'Beispielstadt',
	countryCode: 'DE',
};

const item = (
	netAmount: number,
	taxRate: number | null = null,
	quantity = 1,
	description = 'Leistung',
) => ({ position: 0, description, quantity, unit: null, unitPrice: null, netAmount, taxRate });

const fields = (overrides: Record<string, unknown>) => ({
	invoiceNumber: 'RE-2026-0100',
	issueDate: '2026-07-14',
	dueDate: '2026-08-13',
	buyerAddress: BUYER,
	...overrides,
});

const run = (f: Record<string, unknown>, extra: Partial<AssembleInput> = {}) =>
	assembleInvoice({ fields: fields(f), seller: SELLER, customers: CUSTOMERS, ...extra });
const codes = (r: ReturnType<typeof assembleInvoice>) => r.checks.map((c) => c.code);
const errors = (r: ReturnType<typeof assembleInvoice>) =>
	r.checks.filter((c) => c.severity === 'error');
const rows = (r: ReturnType<typeof assembleInvoice>) =>
	r.invoice.taxSummary as Array<Record<string, unknown>>;
const lines = (r: ReturnType<typeof assembleInvoice>) =>
	r.invoice.items as Array<Record<string, unknown>>;

describe('assemble — several tax rates', () => {
	it('builds one tax row per rate from the line items, tax = base × rate (BR-S-09)', () => {
		const r = run({
			items: [item(100, 19), item(50, 7), item(200, 19)],
			subtotal: 350,
			// the scalar field holds the first printed VAT line only — it is not the total
			taxAmount: 57,
			total: 410.5,
		});
		expect(errors(r)).toEqual([]);
		expect(rows(r)).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 300, taxAmount: 57 },
			{ taxRate: 7, taxCategoryCode: 'S', netAmount: 50, taxAmount: 3.5 },
		]);
		expect(r.invoice.total).toBe(410.5);
	});

	it('takes a printed breakdown as the rows and checks it against the lines per rate', () => {
		const ok = run({
			items: [item(100, 19), item(50, 7)],
			taxBreakdown: [
				{ taxRate: 19, netAmount: 100, taxAmount: 19 },
				{ taxRate: 7, netAmount: 50, taxAmount: 3.5 },
			],
			subtotal: 150,
			total: 172.5,
		});
		expect(errors(ok)).toEqual([]);
		expect(rows(ok).map((x) => [x.taxRate, x.netAmount, x.taxAmount])).toEqual([
			[19, 100, 19],
			[7, 50, 3.5],
		]);

		const wrongTax = run({
			items: [item(100, 19), item(50, 7)],
			taxBreakdown: [
				{ taxRate: 19, netAmount: 100, taxAmount: 19 },
				{ taxRate: 7, netAmount: 50, taxAmount: 5 },
			],
			subtotal: 150,
			total: 174,
		});
		const mismatch = wrongTax.checks.find((c) => c.code === CHECK.TAX_MISMATCH);
		expect(mismatch?.field).toBe('taxSummary[1]');
		expect(mismatch?.message).toMatch(/7% of 50\.00 = 3\.50, the document states 5\.00/);

		const wrongLines = run({
			items: [item(120, 19), item(50, 7)],
			taxBreakdown: [
				{ taxRate: 19, netAmount: 100, taxAmount: 19 },
				{ taxRate: 7, netAmount: 50, taxAmount: 3.5 },
			],
			subtotal: 170,
			total: 192.5,
		});
		expect(
			wrongLines.checks.some((c) => /Line items at 19% add up to 120\.00/.test(c.message)),
		).toBe(true);
	});

	it('merges a printed breakdown per rate and fills a missing net base from the lines', () => {
		const r = run({
			items: [item(100, 19), item(200, 19)],
			taxBreakdown: [
				{ taxRate: 19, netAmount: null, taxAmount: 19 },
				{ taxRate: 19, netAmount: null, taxAmount: 38 },
			],
			subtotal: 300,
			total: 357,
		});
		expect(errors(r)).toEqual([]);
		expect(rows(r)).toEqual([{ taxRate: 19, taxCategoryCode: 'S', netAmount: 300, taxAmount: 57 }]);
	});

	it('does not compare the sum of line taxes with the tax rows (25 × 33,33 at 19 %)', () => {
		const r = run({
			items: Array.from({ length: 25 }, () => item(33.33, 19)),
			subtotal: 833.25,
			taxAmount: 158.32,
			total: 991.57,
		});
		expect(errors(r)).toEqual([]);
		expect(rows(r)[0]).toMatchObject({ netAmount: 833.25, taxAmount: 158.32 });
		// the lines themselves carry the rounded tax of each line
		expect(lines(r)[0].taxAmount).toBe(6.33);
	});

	it('refuses to guess the rate of lines without one when the document prints two rates', () => {
		const r = run({
			items: [item(100), item(50)],
			taxBreakdown: [
				{ taxRate: 19, netAmount: 100, taxAmount: 19 },
				{ taxRate: 7, netAmount: 50, taxAmount: 3.5 },
			],
			subtotal: 150,
			total: 172.5,
		});
		expect(r.ok).toBe(false);
		const c = r.checks.find((x) => x.code === CHECK.TAX_MISMATCH && x.field === 'items');
		expect(c?.message).toMatch(/Line item\(s\) 1, 2 carry no tax rate .* 2 rates/);
	});

	it('uses the single printed rate for lines without one', () => {
		const r = run({
			items: [item(100), item(50)],
			taxBreakdown: [{ taxRate: 7, netAmount: null, taxAmount: 10.5 }],
			subtotal: 150,
			total: 160.5,
		});
		expect(errors(r)).toEqual([]);
		expect(lines(r).map((l) => l.taxRate)).toEqual([7, 7]);
		expect(rows(r)).toEqual([
			{ taxRate: 7, taxCategoryCode: 'S', netAmount: 150, taxAmount: 10.5 },
		]);
	});
});

describe('assemble — document sign', () => {
	it('keeps a credit note with mixed lines consistent: one sign, the quantity carries the rest', () => {
		const r = run({
			documentType: 'credit_note',
			items: [item(-1000, 19, 1, 'Gutschrift'), item(50, 19, 1, 'Bearbeitungsgebühr')],
			subtotal: -950,
			taxAmount: -180.5,
			total: -1130.5,
		});
		expect(errors(r)).toEqual([]);
		expect(r.invoice.type).toBe('credit_note');
		expect(lines(r).map((l) => [l.quantity, l.unitPrice, l.netAmount])).toEqual([
			[1, 1000, 1000],
			[-1, 50, -50],
		]);
		expect(r.invoice).toMatchObject({ subtotal: 950, total: 1130.5 });
		expect(rows(r)).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 950, taxAmount: 180.5 },
		]);
	});

	it('leaves a credit note printed with positive amounts positive', () => {
		const r = run({
			documentType: 'credit_note',
			items: [item(100, 19)],
			subtotal: 100,
			taxAmount: 19,
			total: 119,
		});
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({ type: 'credit_note', subtotal: 100, total: 119 });
		expect(lines(r)[0]).toMatchObject({ quantity: 1, netAmount: 100 });
	});

	it('keeps a correction as printed — negative quantities, positive unit prices — and says so', () => {
		const r = run({
			documentType: 'correction',
			referencedInvoiceNumber: 'RE-2026-0042',
			referencedInvoiceDate: '2026-07-14',
			items: [item(-200, 19, 2)],
			subtotal: -200,
			taxAmount: -38,
			total: -238,
		});
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({
			type: 'correction',
			subtotal: -200,
			total: -238,
			referencedInvoiceNumber: 'RE-2026-0042',
			referencedInvoiceDate: '2026-07-14',
		});
		expect(lines(r)[0]).toMatchObject({ quantity: -2, unitPrice: 100, netAmount: -200 });
		expect(rows(r)[0]).toMatchObject({ netAmount: -200, taxAmount: -38 });
		expect(codes(r)).toContain(CHECK.DOCUMENT_TYPE_AMBIGUOUS);
		expect((r.invoice.paymentTerms as { description: string }).description).toMatch(/credit note/);
	});

	it('passes every API type through and warns about an unknown one', () => {
		expect(
			run({ items: [item(10, 19)], total: 11.9 }, { documentType: 'partial_construction' }).invoice
				.type,
		).toBe('partial_construction');
		expect(
			run({ documentType: 'final_construction', items: [item(10, 19)], total: 11.9 }).invoice.type,
		).toBe('final_construction');
		const odd = run({ documentType: 'storno', items: [item(10, 19)], total: 11.9 });
		expect(odd.invoice.type).toBe('invoice');
		expect(odd.checks.find((c) => c.code === CHECK.DOCUMENT_TYPE_AMBIGUOUS)?.message).toMatch(
			/Unknown document type "storno"/,
		);
	});
});

describe('assemble — references, periods, dates', () => {
	it('warns on a credit note or correction without the referenced invoice, ok stays true', () => {
		const cn = run({ documentType: 'credit_note', items: [item(-100, 19)], total: -119 });
		expect(cn.ok).toBe(true);
		expect(cn.checks.find((c) => c.code === CHECK.REFERENCE_MISSING)).toMatchObject({
			severity: 'warning',
			field: 'referencedInvoiceNumber',
		});
		const withRef = run({
			documentType: 'credit_note',
			referencedInvoiceNumber: 'RE-2026-0042',
			items: [item(-100, 19)],
			total: -119,
		});
		expect(codes(withRef)).not.toContain(CHECK.REFERENCE_MISSING);
		expect(withRef.invoice.referencedInvoiceNumber).toBe('RE-2026-0042');
		expect(withRef.invoice.referencedInvoiceDate).toBeUndefined();
		expect(codes(run({ items: [item(100, 19)], total: 119 }))).not.toContain(
			CHECK.REFERENCE_MISSING,
		);
	});

	it('emits the service period only as a complete, ordered pair', () => {
		const pair = run({
			items: [item(100, 19)],
			total: 119,
			servicePeriod: { start: '2026-07-01', end: '2026-07-31' },
		});
		expect(pair.invoice.servicePeriod).toEqual({ start: '2026-07-01', end: '2026-07-31' });
		const split = run({
			items: [item(100, 19)],
			total: 119,
			servicePeriodStart: '2026-07-01',
			servicePeriodEnd: '2026-07-31',
		});
		expect(split.invoice.servicePeriod).toEqual({ start: '2026-07-01', end: '2026-07-31' });
		const half = run({ items: [item(100, 19)], total: 119, servicePeriodStart: '2026-07-01' });
		expect(half.invoice.servicePeriod).toBeUndefined();
		expect(errors(half)).toEqual([]);
		const reversed = run({
			items: [item(100, 19)],
			total: 119,
			servicePeriod: { start: '2026-07-31', end: '2026-07-01' },
		});
		expect(reversed.invoice.servicePeriod).toBeUndefined();
		expect(reversed.checks.find((c) => c.field === 'servicePeriod')?.code).toBe(
			CHECK.MISSING_FIELD,
		);
	});

	it('passes delivery date, contract and project number through', () => {
		const r = run({
			items: [item(100, 19)],
			total: 119,
			deliveryDate: '2026-07-10',
			contractNumber: 'V-2026-11',
			projectNumber: 'P-7',
		});
		expect(r.invoice).toMatchObject({
			deliveryDate: '2026-07-10',
			contractNumber: 'V-2026-11',
			projectNumber: 'P-7',
		});
		const bad = run({ items: [item(100, 19)], total: 119, deliveryDate: '10.07.2026' });
		expect(bad.invoice.deliveryDate).toBeUndefined();
		expect(bad.checks.find((c) => c.field === 'deliveryDate')?.code).toBe(CHECK.MISSING_FIELD);
	});
});

describe('assemble — partial invoices, prepaid amount, document allowance', () => {
	it('carries the prepaid amount (BT-113) and checks the amount due against it (BR-CO-16)', () => {
		const ok = run({
			documentType: 'partial',
			items: [item(10000, 19)],
			subtotal: 10000,
			taxAmount: 1900,
			total: 11900,
			prepaidAmount: -5950,
			amountDue: 5950,
		});
		expect(errors(ok)).toEqual([]);
		expect(ok.invoice).toMatchObject({ type: 'partial', total: 11900, prepaidAmount: 5950 });
		expect(ok.invoice.amountDue).toBeUndefined();

		const dueIsGross = run({
			items: [item(10000, 19)],
			subtotal: 10000,
			total: 11900,
			prepaidAmount: 5950,
			amountDue: 11900,
		});
		const c = dueIsGross.checks.find((x) => x.field === 'amountDue');
		expect(c?.code).toBe(CHECK.TOTALS_MISMATCH);
		expect(c?.message).toMatch(
			/11900\.00 − prepaid 5950\.00 = 5950\.00.*amount due as the gross total/,
		);

		const overpaid = run({ items: [item(100, 19)], total: 119, prepaidAmount: 200 });
		expect(overpaid.checks.find((x) => x.field === 'prepaidAmount')).toMatchObject({
			code: CHECK.TOTALS_MISMATCH,
			severity: 'warning',
		});
		expect(overpaid.ok).toBe(true);
	});

	it('models a share of the order sum as a document allowance: subtotal stays the line sum (BT-106)', () => {
		const r = run({
			items: [item(10000, 19, 1, 'Auftrag laut Angebot')],
			subtotal: 10000,
			allowanceAmount: 6500,
			allowancePercentage: 65,
			taxAmount: 665,
			total: 4165,
		});
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({ subtotal: 10000, total: 4165 });
		expect(rows(r)).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 3500, taxAmount: 665 },
		]);
		expect(r.invoice.allowancesCharges).toEqual([
			{
				isCharge: false,
				amount: 6500,
				percentage: 65,
				baseAmount: 10000,
				reason: 'Allowance as stated on the document',
				taxRate: 19,
				taxCategoryCode: 'S',
			},
		]);
		const reasoned = run(
			{
				items: [item(100, 19)],
				allowanceAmount: 10,
				total: 107.1,
				allowanceReason: 'Nicht abgerufener Anteil',
			},
			{ defaults: { allowanceReason: 'ignored' } },
		);
		expect((reasoned.invoice.allowancesCharges as Array<{ reason: string }>)[0].reason).toBe(
			'Nicht abgerufener Anteil',
		);
	});

	it('refuses to split one allowance across two tax rates', () => {
		const r = run({
			items: [item(100, 19), item(100, 7)],
			subtotal: 200,
			allowanceAmount: 50,
			total: 178.5,
		});
		expect(r.ok).toBe(false);
		expect(r.checks.find((c) => c.field === 'allowanceAmount')?.code).toBe(CHECK.TAX_MISMATCH);
		expect(r.invoice.allowancesCharges).toBeUndefined();
	});
});

describe('assemble — tax category of 0 % rows', () => {
	it('uses the printed category and exemption for 0 % rows, and needs the buyer VAT ID for AE', () => {
		const ae = run({
			items: [item(1000, 0)],
			subtotal: 1000,
			total: 1000,
			taxCategoryCode: 'AE',
			taxExemptionReason: 'Steuerschuldnerschaft des Leistungsempfängers',
			taxExemptionReasonCode: 'VATEX-EU-AE',
		});
		expect(ae.checks.find((c) => c.field === 'buyer.vatId')?.code).toBe(
			CHECK.BUYER_ADDRESS_INCOMPLETE,
		);
		expect(rows(ae)).toEqual([
			{
				taxRate: 0,
				taxCategoryCode: 'AE',
				netAmount: 1000,
				taxAmount: 0,
				exemptionReason: 'Steuerschuldnerschaft des Leistungsempfängers',
				exemptionReasonCode: 'VATEX-EU-AE',
			},
		]);
		const withVat = run(
			{ items: [item(1000, 0)], subtotal: 1000, total: 1000, taxCategoryCode: 'AE' },
			{
				customers: {
					'beispiel kunde ag': { ...CUSTOMERS['beispiel kunde ag'], vatId: 'DE999999999' },
				},
			},
		);
		expect(errors(withVat)).toEqual([]);
		expect(lines(withVat)[0].taxCategoryCode).toBe('AE');
		const plain = run({ items: [item(1000, 0)], subtotal: 1000, total: 1000 });
		expect(rows(plain)[0]).toMatchObject({ taxCategoryCode: 'Z' });
	});
});
