import { description, execute } from '../nodes/Pdf2Invoice/actions/assembleInvoice.operation';
import { DOCUMENT_TYPES } from '../shared/document-types';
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

	it('applies Defaults › Unit to items without a captured unit', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				fields,
				documentType: 'auto',
				seller: SELLER,
				buyerSource: 'customers',
				customers: CUSTOMERS,
				defaults: { unit: 'HUR' },
				options: {},
			},
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		const items = (out.json.invoice as { items: Array<{ unit: string }> }).items;
		expect(items).toHaveLength(3);
		expect(items.map((p) => p.unit)).toEqual(['HUR', 'HUR', 'HUR']);
	});

	it('emits a failure item with continueOnFail when seller or customer table is no object', async () => {
		const base = {
			fields,
			documentType: 'auto',
			buyerSource: 'customers',
			defaults: {},
			options: {},
		};
		const badSeller = createMockExecuteFunctions({
			nodeParameters: { ...base, seller: 'Musterfirma GmbH', customers: CUSTOMERS },
			continueOnFail: true,
		});
		const [failed] = await execute.call(badSeller, [createMockItem()]);
		expect(failed.json).toMatchObject({ success: false, ok: false });
		expect(String(failed.json.error)).toMatch(/Seller must be a JSON object/);
		expect(failed.pairedItem).toEqual({ item: 0 });

		const badTable = createMockExecuteFunctions({
			nodeParameters: { ...base, seller: SELLER, customers: 'nope' },
			continueOnFail: true,
		});
		const [failedTable] = await execute.call(badTable, [createMockItem()]);
		expect(String(failedTable.json.error)).toMatch(/Customer Table must be a JSON object/);
	});
});

describe('assembleInvoice.operation — document types', () => {
	it('offers every DE-relevant API type, sorted by name, and passes the choice through', async () => {
		const param = description.find((p) => p.name === 'documentType') as {
			options: Array<{ name: string; value: string }>;
		};
		const values = param.options.map((o) => o.value);
		expect(values[0]).toBe('auto');
		for (const v of values.slice(1)) expect(DOCUMENT_TYPES).toContain(v);
		expect(values).toEqual(
			expect.arrayContaining([
				'correction',
				'partial',
				'partial_construction',
				'final_construction',
			]),
		);
		const names = param.options.map((o) => o.name);
		expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

		const fn = createMockExecuteFunctions({
			nodeParameters: {
				fields: { ...fields, referencedInvoiceNumber: 'RE-2026-0001' },
				documentType: 'correction',
				seller: SELLER,
				buyerSource: 'customers',
				customers: CUSTOMERS,
				defaults: {},
				options: {},
			},
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		expect(out.json.documentType).toBe('correction');
		expect((out.json.invoice as { type: string }).type).toBe('correction');
	});
});
