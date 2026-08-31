import { NodeOperationError } from 'n8n-workflow';

import { execute } from '../nodes/Pdf2Invoice/actions/normalizeText.operation';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

describe('normalizeText.operation', () => {
	it('cleans pages, keeps input fields and flags scans', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				text: ['Hallo  Welt \n\n\n\nEnde', ''],
				options: { pageCount: 2, pdfInfo: { Creator: 'Word' } },
			},
		});
		const [out] = await execute.call(fn, [createMockItem({ sourceFile: 'a.pdf' })]);
		expect(out.json.sourceFile).toBe('a.pdf');
		expect(out.json.text).toEqual(['Hallo Welt\n\nEnde', '']);
		expect((out.json.stats as { isLikelyScanned: boolean }).isLikelyScanned).toBe(true);
		expect((out.json.meta as { creator: string }).creator).toBe('Word');
	});

	it('parses a JSON string parameter and can drop input fields', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: { text: '["a","b"]', options: { includeInput: false } },
		});
		const [out] = await execute.call(fn, [createMockItem({ sourceFile: 'a.pdf' })]);
		expect(out.json.sourceFile).toBeUndefined();
		expect(out.json.text).toEqual(['a', 'b']);
	});

	it('routes a failing expression to a failure item with continueOnFail, else throws', async () => {
		const nodeParameters = {
			text: () => {
				throw new Error('Expression failed');
			},
			options: {},
		};
		const lenient = createMockExecuteFunctions({ nodeParameters, continueOnFail: true });
		const [failed] = await execute.call(lenient, [createMockItem()]);
		expect(failed.json).toEqual({ success: false, error: 'Expression failed' });
		expect(failed.pairedItem).toEqual({ item: 0 });

		const strict = createMockExecuteFunctions({ nodeParameters });
		let thrown: unknown;
		try {
			await execute.call(strict, [createMockItem()]);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(NodeOperationError);
		expect((thrown as NodeOperationError).message).toContain('Expression failed');
	});
});
