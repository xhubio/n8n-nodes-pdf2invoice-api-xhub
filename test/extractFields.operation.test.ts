import { execute } from '../nodes/Pdf2Invoice/actions/extractFields.operation';
import { ATTACHMENT_PAGE, INVOICE_TEXT, INVOICE_TEXT_VARIANT } from './fixtures/texts';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

describe('extractFields.operation', () => {
	it('emits one item per document with the preset', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				pages: [INVOICE_TEXT, ATTACHMENT_PAGE, INVOICE_TEXT_VARIANT],
				rulesSource: 'generic-invoice-de',
				options: { includeInput: true },
			},
		});
		const out = await execute.call(fn, [createMockItem({ sourceFile: 'a.pdf' })]);
		expect(out).toHaveLength(2);
		expect(out.map((o) => (o.json.fields as { invoiceNumber: string }).invoiceNumber)).toEqual([
			'RE-2026-0042',
			'RE-2026-0043',
		]);
		expect(out[0].json.documentsFound).toBe(2);
		expect(out[0].json.sourceFile).toBe('a.pdf');
		expect(out[1].json.pairedItem).toBeUndefined();
		expect(out[1].pairedItem).toEqual({ item: 0 });
	});

	it('uses custom rules given as JSON string and reports bad rules by path', async () => {
		const rules = JSON.stringify({
			version: 1,
			fields: { invoiceNumber: { anchor: 'Rechnungsnummer', transform: 'id', required: true } },
		});
		const fn = createMockExecuteFunctions({
			nodeParameters: { pages: INVOICE_TEXT, rulesSource: 'custom', rules, options: {} },
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		expect((out.json.fields as { invoiceNumber: string }).invoiceNumber).toBe('RE-2026-0042');

		const bad = createMockExecuteFunctions({
			nodeParameters: {
				pages: INVOICE_TEXT,
				rulesSource: 'custom',
				rules: '{"version":1,"fields":{"a":{}}}',
				options: {},
			},
		});
		await expect(execute.call(bad, [createMockItem()])).rejects.toThrow(
			/fields\.a: needs exactly one/,
		);
	});

	it('handles "no document" per option and refuses scans', async () => {
		const item = createMockExecuteFunctions({
			nodeParameters: { pages: [ATTACHMENT_PAGE], rulesSource: 'generic-invoice-de', options: {} },
		});
		const [empty] = await execute.call(item, [createMockItem()]);
		expect(empty.json.documentsFound).toBe(0);
		expect(String((empty.json.warnings as string[])[0])).toMatch(/No document recognised/);

		const skip = createMockExecuteFunctions({
			nodeParameters: {
				pages: [ATTACHMENT_PAGE],
				rulesSource: 'generic-invoice-de',
				options: { noDocumentBehaviour: 'skip' },
			},
		});
		expect(await execute.call(skip, [createMockItem()])).toHaveLength(0);

		const scan = createMockExecuteFunctions({
			nodeParameters: {
				pages: [''],
				rulesSource: 'generic-invoice-de',
				options: { isLikelyScanned: true },
			},
			continueOnFail: true,
		});
		const [failed] = await execute.call(scan, [createMockItem()]);
		expect(failed.json.success).toBe(false);
		expect(String(failed.json.error)).toMatch(/no text layer/);
	});
});
