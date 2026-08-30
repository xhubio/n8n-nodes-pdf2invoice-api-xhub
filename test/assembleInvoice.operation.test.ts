import { execute } from '../nodes/Pdf2Invoice/actions/assembleInvoice.operation';
import { extractDocuments } from '../shared/extract';
import { getPreset } from '../shared/presets';
import { compileRules } from '../shared/rules';
import { CUSTOMERS, INVOICE_TEXT, SELLER } from './fixtures/texts';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

const fields = extractDocuments([INVOICE_TEXT], compileRules(getPreset('generic-invoice-de')))[0]
	.fields;

describe('assembleInvoice.operation', () => {
	it('assembles from the customer table', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				fields,
				documentType: 'auto',
				seller: JSON.stringify(SELLER),
				buyerSource: 'customers',
				customers: CUSTOMERS,
				defaults: {},
				options: {},
			},
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		expect(out.json.ok).toBe(true);
		expect(out.json.errorCount).toBe(0);
		expect((out.json.invoice as { invoiceNumber: string }).invoiceNumber).toBe('RE-2026-0042');
		expect(out.json.recipient).toBe('accounts-payable@example.org');
	});

	it('returns ok=false with checks, or throws with Fail on Errors', async () => {
		const base = {
			fields,
			documentType: 'auto',
			seller: SELLER,
			buyerSource: 'customers',
			customers: {},
			defaults: {},
		};
		const [out] = await execute.call(
			createMockExecuteFunctions({ nodeParameters: { ...base, options: {} } }),
			[createMockItem()],
		);
		expect(out.json.ok).toBe(false);
		expect((out.json.checks as Array<{ code: string }>).map((c) => c.code)).toContain(
			'PDF2INV_BUYER_UNKNOWN',
		);

		const strict = createMockExecuteFunctions({
			nodeParameters: { ...base, options: { failOnError: true } },
		});
		await expect(execute.call(strict, [createMockItem()])).rejects.toThrow(/PDF2INV_BUYER_UNKNOWN/);
	});

	it('rejects non-object inputs clearly', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				fields: 'nope',
				documentType: 'auto',
				seller: SELLER,
				buyerSource: 'buyer',
				buyer: {},
				defaults: {},
				options: {},
			},
		});
		await expect(execute.call(fn, [createMockItem()])).rejects.toThrow(
			/Fields must be a JSON object/,
		);
	});
});
