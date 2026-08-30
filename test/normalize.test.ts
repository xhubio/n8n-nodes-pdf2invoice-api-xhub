import { cleanText, normalizeText, parsePdfDate, toPageStrings } from '../shared/normalize';

describe('normalize', () => {
	it('cleans hyphenation, spaces and blank lines', () => {
		expect(cleanText('Vorjahres-\nvergleich   der   Kosten  \n\n\n\nEnde ')).toBe(
			'Vorjahresvergleich der Kosten\n\nEnde',
		);
	});

	it('parses PDF and XMP dates', () => {
		expect(parsePdfDate("D:20260714103000+02'00'")).toBe('2026-07-14T08:30:00.000Z');
		expect(parsePdfDate('2026-08-05T13:27:54.000Z')).toBe('2026-08-05T13:27:54.000Z');
		expect(parsePdfDate('garbage')).toBeNull();
	});

	it('accepts strings, string arrays and page objects', () => {
		expect(toPageStrings('a')).toEqual(['a']);
		expect(toPageStrings(['a', 'b'])).toEqual(['a', 'b']);
		expect(toPageStrings([{ text: 'a' }, { text: 'b' }])).toEqual(['a', 'b']);
		expect(toPageStrings(null)).toEqual([]);
	});

	it('flags scans and reads metadata', () => {
		const r = normalizeText(['', ' '], {
			pageCount: 2,
			info: { Creator: 'Word', CreationDate: 'D:20260714' },
		});
		expect(r.stats).toEqual({ pages: 2, characters: 0, charsPerPage: 0, isLikelyScanned: true });
		expect(r.meta.creator).toBe('Word');
		expect(r.meta.createdAt).toBe('2026-07-14T00:00:00.000Z');
		const ok = normalizeText(['x'.repeat(500), 'y'.repeat(300)]);
		expect(ok.stats.isLikelyScanned).toBe(false);
		expect(ok.pages.map((p) => p.index)).toEqual([1, 2]);
		expect(ok.text).toHaveLength(2);
	});
});
