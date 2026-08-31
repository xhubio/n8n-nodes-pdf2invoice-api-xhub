import { NodeOperationError } from 'n8n-workflow';

import { execute } from '../nodes/Pdf2Invoice/actions/extractFields.operation';
import * as rulesModule from '../shared/rules';
import {
	ATTACHMENT_PAGE,
	CREDIT_NOTE_TEXT,
	INVOICE_TEXT,
	INVOICE_TEXT_VARIANT,
} from './fixtures/texts';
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
		let thrown: unknown;
		try {
			await execute.call(bad, [createMockItem()]);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(NodeOperationError);
		const message = (thrown as NodeOperationError).message;
		expect(message).toMatch(/fields\.a: needs exactly one/);
		// passed through untouched — a double wrap would repeat the text
		expect(message.match(/needs exactly one/g)).toHaveLength(1);
	});

	it('compiles every distinct custom rule set once and applies it per item', async () => {
		const byLabel = (label: string) =>
			JSON.stringify({
				version: 1,
				fields: { invoiceNumber: { anchor: label, transform: 'id', required: true } },
			});
		const pages = [INVOICE_TEXT, CREDIT_NOTE_TEXT, INVOICE_TEXT_VARIANT];
		const rules = [
			byLabel('Rechnungsnummer'),
			byLabel('Gutschrift Nr.'),
			byLabel('Rechnungsnummer'),
		];
		const spy = jest.spyOn(rulesModule, 'loadRules');
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				pages: (i: number) => pages[i],
				rulesSource: 'custom',
				rules: (i: number) => rules[i],
				options: {},
			},
		});
		const out = await execute.call(fn, [createMockItem(), createMockItem(), createMockItem()]);
		expect(out.map((o) => (o.json.fields as { invoiceNumber: string }).invoiceNumber)).toEqual([
			'RE-2026-0042',
			'GS-2026-0007',
			'RE-2026-0043',
		]);
		expect(out.map((o) => o.pairedItem)).toEqual([{ item: 0 }, { item: 1 }, { item: 2 }]);
		// two distinct rule sets → compiled twice, not three times and not once
		expect(spy).toHaveBeenCalledTimes(2);
		spy.mockRestore();
	});

	it('handles "no document" per option and refuses scans', async () => {
		const item = createMockExecuteFunctions({
			nodeParameters: { pages: [ATTACHMENT_PAGE], rulesSource: 'generic-invoice-de', options: {} },
		});
		const [empty] = await execute.call(item, [createMockItem()]);
		expect(empty.json.documentsFound).toBe(0);
		expect(empty.json.missingRequired).toEqual([]);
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
