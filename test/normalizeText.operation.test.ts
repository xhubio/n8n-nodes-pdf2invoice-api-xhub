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
});
