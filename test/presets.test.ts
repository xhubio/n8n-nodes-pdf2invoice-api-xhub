/**
 * The bundled presets end to end: text → extract → assemble. One block per
 * preset, one document per shape it is meant to read.
 */
import { assembleInvoice } from '../shared/assemble';
import { CHECK } from '../shared/checks';
import { extractDocuments } from '../shared/extract';
import { getPreset } from '../shared/presets';
import { type Rules, compileRules } from '../shared/rules';
import {
	CORRECTION_TEXT,
	CREDIT_NOTE_WITH_REFERENCE_TEXT,
	CUSTOMERS,
	INVOICE_TEXT,
	INVOICE_TWO_RATES_TEXT,
	PARTIAL_INVOICE_TEXT,
	SELLER,
	SHARE_INVOICE_TEXT,
	STORNO_TEXT,
} from './fixtures/texts';

const read = (preset: string, text: string) =>
	extractDocuments([text], compileRules(getPreset(preset)))[0];
const assemble = (doc: ReturnType<typeof read>) =>
	assembleInvoice({ fields: doc.fields, seller: SELLER, customers: CUSTOMERS });
const errors = (r: ReturnType<typeof assembleInvoice>) =>
	r.checks.filter((c) => c.severity === 'error');
const codes = (r: ReturnType<typeof assembleInvoice>) => r.checks.map((c) => c.code);

describe('preset generic-invoice-de', () => {
	it('reads the service period and the VAT line as structured data', () => {
		const doc = read('generic-invoice-de', INVOICE_TEXT);
		expect(doc.fields.servicePeriod).toEqual({ start: '2026-07-01', end: '2026-07-31' });
		expect(doc.fields.taxBreakdown).toEqual([{ taxRate: 19, netAmount: null, taxAmount: 389.5 }]);
		const r = assemble(doc);
		expect(r.checks).toEqual([]);
		expect(r.invoice.servicePeriod).toEqual({ start: '2026-07-01', end: '2026-07-31' });
		expect(r.invoice.taxSummary).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 2050, taxAmount: 389.5 },
		]);
	});

	it('names the missing net bases on a two-rate document its line pattern cannot read', () => {
		const doc = read('generic-invoice-de', INVOICE_TWO_RATES_TEXT);
		expect(doc.fields.taxBreakdown).toEqual([
			{ taxRate: 19, netAmount: null, taxAmount: 190 },
			{ taxRate: 7, netAmount: null, taxAmount: 3.5 },
		]);
		expect(doc.missing).toEqual(
			expect.arrayContaining(['taxBreakdown[0].netAmount', 'taxBreakdown[1].netAmount']),
		);
		const r = assemble(doc);
		expect(r.ok).toBe(false);
		expect(errors(r).every((c) => c.code === CHECK.TAX_MISMATCH)).toBe(true);
	});

	it('assembles the two-rate document once the line pattern names the rate', () => {
		const rules = getPreset('generic-invoice-de') as Rules & { items: { line: string } };
		rules.items.line =
			'^(?<description>.+?)\\s+(?<netAmount>-?\\d[\\d.]*,\\d{2})\\s*EUR\\s+(?<taxRate>\\d+)\\s*%$';
		const [doc] = extractDocuments([INVOICE_TWO_RATES_TEXT], compileRules(rules));
		const r = assemble(doc);
		expect(errors(r)).toEqual([]);
		expect(r.invoice.taxSummary).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 1000, taxAmount: 190 },
			{ taxRate: 7, taxCategoryCode: 'S', netAmount: 50, taxAmount: 3.5 },
		]);
		expect(r.invoice).toMatchObject({ subtotal: 1050, total: 1243.5 });
	});
});

describe('preset generic-credit-note-de', () => {
	it('reads the referenced invoice and carries it into the credit note', () => {
		const doc = read('generic-credit-note-de', CREDIT_NOTE_WITH_REFERENCE_TEXT);
		expect(doc.fields.referencedInvoiceNumber).toBe('RE-2026-0031');
		expect(doc.fields.referencedInvoiceDate).toBe('2026-06-02');
		const r = assemble(doc);
		expect(errors(r)).toEqual([]);
		expect(codes(r)).not.toContain(CHECK.REFERENCE_MISSING);
		expect(r.invoice).toMatchObject({
			type: 'credit_note',
			referencedInvoiceNumber: 'RE-2026-0031',
			referencedInvoiceDate: '2026-06-02',
			subtotal: 1991.11,
			total: 2130.49,
		});
	});
});

describe('preset generic-partial-invoice-de', () => {
	it('reads a partial invoice with prepaid instalments and amount due', () => {
		const doc = read('generic-partial-invoice-de', PARTIAL_INVOICE_TEXT);
		expect(doc.document.type).toBe('partial');
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'AR-2026-0003',
			issueDate: '2026-07-31',
			dueDate: '2026-08-14',
			orderNumber: 'A-2026-17',
			contractNumber: 'V-2026-11',
			deliveryDate: '2026-07-31',
			subtotal: 50000,
			taxAmount: 9500,
			total: 59500,
			prepaidAmount: 23800,
			amountDue: 35700,
		});
		expect((doc.fields.items as unknown[]).length).toBe(2);
		const r = assemble(doc);
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({
			type: 'partial',
			subtotal: 50000,
			total: 59500,
			prepaidAmount: 23800,
			contractNumber: 'V-2026-11',
			deliveryDate: '2026-07-31',
		});
		expect(r.invoice.amountDue).toBeUndefined();
	});

	it('reads a share of the order sum as a document allowance', () => {
		const doc = read('generic-partial-invoice-de', SHARE_INVOICE_TEXT);
		expect(doc.document.type).toBe('partial');
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'TR-2026-0001',
			allowanceAmount: 6500,
			allowancePercentage: 65,
			taxableAmount: 3500,
			total: 4165,
			servicePeriod: { start: '2026-07-01', end: '2026-07-15' },
		});
		expect(doc.fields.subtotal).toBeNull();
		const r = assemble(doc);
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({ subtotal: 10000, total: 4165 });
		expect(r.invoice.taxSummary).toEqual([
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
	});
});

describe('preset generic-correction-de', () => {
	it('reads a corrected invoice with its reference, amounts as printed', () => {
		const doc = read('generic-correction-de', CORRECTION_TEXT);
		expect(doc.document.type).toBe('correction');
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'RK-2026-0002',
			issueDate: '2026-07-20',
			dueDate: '2026-08-19',
			referencedInvoiceNumber: 'RE-2026-0042',
			referencedInvoiceDate: '2026-07-14',
			subtotal: 1450,
			total: 1725.5,
			notes: 'Korrekturgrund: Falsche Menge in Position 1',
		});
		const r = assemble(doc);
		expect(r.checks).toEqual([]);
		expect(r.invoice).toMatchObject({
			type: 'correction',
			referencedInvoiceNumber: 'RE-2026-0042',
			referencedInvoiceDate: '2026-07-14',
			subtotal: 1450,
			total: 1725.5,
		});
	});

	it('reads a Storno with negative amounts as a credit note with positive amounts', () => {
		const doc = read('generic-correction-de', STORNO_TEXT);
		expect(doc.document.type).toBe('credit_note');
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'ST-2026-0005',
			referencedInvoiceNumber: 'RE-2026-0042',
			subtotal: -2050,
			total: -2439.5,
		});
		const items = doc.fields.items as Array<{ quantity: number; netAmount: number }>;
		expect(items.map((i) => [i.quantity, i.netAmount])).toEqual([
			[-10, -1500],
			[1, -250],
			[-3, -300],
		]);
		const r = assemble(doc);
		expect(errors(r)).toEqual([]);
		expect(r.invoice).toMatchObject({ type: 'credit_note', subtotal: 2050, total: 2439.5 });
		const lines = r.invoice.items as Array<{
			quantity: number;
			unitPrice: number;
			netAmount: number;
		}>;
		expect(lines.map((l) => [l.quantity, l.unitPrice, l.netAmount])).toEqual([
			[10, 150, 1500],
			[1, 250, 250],
			[3, 100, 300],
		]);
		expect(r.invoice.taxSummary).toEqual([
			{ taxRate: 19, taxCategoryCode: 'S', netAmount: 2050, taxAmount: 389.5 },
		]);
	});
});
