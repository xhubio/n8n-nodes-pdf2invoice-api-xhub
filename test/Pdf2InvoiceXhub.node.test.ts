import { Pdf2InvoiceXhub } from '../nodes/Pdf2Invoice/Pdf2InvoiceXhub.node';
import { INVOICE_TEXT } from './fixtures/texts';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

describe('Pdf2InvoiceXhub node', () => {
	const node = new Pdf2InvoiceXhub();

	it('describes five operations, no credentials, no network', () => {
		const op = node.description.properties.find((p) => p.name === 'operation');
		expect((op?.options as Array<{ value: string }>).map((o) => o.value)).toEqual([
			'assembleInvoice',
			'checkDuplicate',
			'extractFields',
			'fingerprint',
			'normalizeText',
		]);
		expect(node.description.credentials ?? []).toEqual([]);
		expect(node.description.name).toBe('pdf2InvoiceXhub');
		expect(node.description.usableAsTool).toBe(true);
	});

	it('dispatches an operation and rejects unknown ones', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: { operation: 'normalizeText', text: INVOICE_TEXT, options: {} },
			items: [createMockItem()],
		});
		const [out] = await node.execute.call(fn);
		expect((out[0].json.stats as { pages: number }).pages).toBe(1);

		const bad = createMockExecuteFunctions({
			nodeParameters: { operation: 'nope' },
			items: [createMockItem()],
		});
		await expect(node.execute.call(bad)).rejects.toThrow(/Unknown operation/);
	});
});
