/**
 * Text normalisation for the output of n8n's "Extract from File" (PDF) node.
 *
 * The raw pdf.js text is untidy: words hyphenated at line ends, runs of
 * spaces, trailing spaces, blank-line blocks. This cleans it page by page and
 * flags PDFs without a text layer: a scanned image PDF yields (almost) no
 * characters — the Extract node does NOT error on that, it returns empty
 * text with a green status.
 */

export interface NormalizedPage {
	/** 1-based page number. */
	index: number;
	text: string;
	chars: number;
}

export interface NormalizeStats {
	pages: number;
	characters: number;
	charsPerPage: number;
	isLikelyScanned: boolean;
}

export interface PdfMeta {
	creator: string | null;
	producer: string | null;
	createdAt: string | null;
	title: string | null;
}

export interface NormalizeResult {
	pages: NormalizedPage[];
	/** Cleaned page texts, one entry per page — the shape Extract Fields expects. */
	text: string[];
	stats: NormalizeStats;
	meta: PdfMeta;
}

export interface NormalizeOptions {
	/** Below this many characters per page the PDF is flagged as a likely scan. Default 100. */
	scanThresholdCharsPerPage?: number;
	/** Page count from the Extract node (`numpages`); defaults to the number of text entries. */
	pageCount?: number;
	/** `info` object from the Extract node (Creator, Producer, CreationDate, Title). */
	info?: Record<string, unknown> | null;
	/** `metadata` object (XMP) from the Extract node. */
	metadata?: Record<string, unknown> | null;
}

export function cleanText(s: unknown): string {
	return String(s ?? '')
		.replace(/\r\n/g, '\n')
		.replace(/-\n(?=[a-zäöüß])/g, '') // re-join words hyphenated at line end
		.replace(/[ \t]+/g, ' ') // collapse runs of spaces
		.replace(/[ \t]+\n/g, '\n') // trailing spaces before a newline
		.replace(/\n{3,}/g, '\n\n') // more than one blank line
		.trim();
}

/** PDF date "D:20260714103000+02'00'" or XMP ISO → ISO-8601, else null. */
export function parsePdfDate(value: unknown): string | null {
	if (!value) return null;
	const raw = String(value).trim();
	if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
		const d = new Date(raw);
		return Number.isNaN(d.getTime()) ? null : d.toISOString();
	}
	const m = raw.match(
		/^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([+-Z])(\d{2})'?(\d{2})'?)?/,
	);
	if (!m) return null;
	const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', sign, oh, om] = m;
	const offset = !sign || sign === 'Z' ? 'Z' : `${sign}${oh}:${om}`;
	const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${offset}`);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Accepts a string, an array of strings, or an array of `{ text }` objects. */
export function toPageStrings(input: unknown): string[] {
	if (input === null || input === undefined) return [];
	if (Array.isArray(input)) {
		return input.map((p) =>
			p !== null && typeof p === 'object' && 'text' in (p as object)
				? String((p as { text: unknown }).text ?? '')
				: String(p ?? ''),
		);
	}
	return [String(input)];
}

export function normalizeText(input: unknown, options: NormalizeOptions = {}): NormalizeResult {
	const rawPages = toPageStrings(input);
	const cleaned = rawPages.map(cleanText);
	const threshold = options.scanThresholdCharsPerPage ?? 100;

	const info = options.info ?? {};
	const xmp = options.metadata ?? {};
	const pick = (...keys: string[]): string | null => {
		for (const k of keys) {
			const v = (info as Record<string, unknown>)[k] ?? (xmp as Record<string, unknown>)[k];
			if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
		}
		return null;
	};

	const characters = cleaned.reduce((sum, p) => sum + p.length, 0);
	const pageCount = options.pageCount && options.pageCount > 0 ? options.pageCount : cleaned.length;
	const charsPerPage = pageCount ? Math.round(characters / pageCount) : 0;

	return {
		pages: cleaned.map((text, i) => ({ index: i + 1, text, chars: text.length })),
		text: cleaned,
		stats: {
			pages: pageCount,
			characters,
			charsPerPage,
			isLikelyScanned: pageCount > 0 && charsPerPage < threshold,
		},
		meta: {
			creator: pick('Creator', 'xmp:CreatorTool'),
			producer: pick('Producer', 'pdf:Producer'),
			createdAt: parsePdfDate(
				(info as Record<string, unknown>).CreationDate ??
					(xmp as Record<string, unknown>)['xmp:CreateDate'],
			),
			title: pick('Title', 'dc:title'),
		},
	};
}
