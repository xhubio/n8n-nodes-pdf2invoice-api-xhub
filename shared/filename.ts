/** File names that survive every file system and mail gateway. */

export function safeName(value: unknown, maxLength = 60): string {
	const s = String(value ?? '')
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, maxLength);
	return s || 'unnamed';
}

const EXTENSION_BY_MIME: Record<string, string> = {
	'application/pdf': 'pdf',
	'application/xml': 'xml',
	'text/xml': 'xml',
	'application/json': 'json',
};

/** pdf for PDF-carrying formats (zugferd, facturx, pdf), xml for everything else. */
export function extensionFor(format: string, mimeType?: string | null): string {
	if (mimeType && EXTENSION_BY_MIME[mimeType]) return EXTENSION_BY_MIME[mimeType];
	const f = String(format ?? '').toLowerCase();
	return /zugferd|factur|pdf/.test(f) ? 'pdf' : 'xml';
}

export interface FileNameInput {
	issueDate?: string | null;
	invoiceNumber?: string | null;
	format: string;
	hash: string;
	extension?: string;
	shortLength?: number;
}

/** `2026-07-14_RE-2026-0042_zugferd_02448127.pdf` */
export function buildFileName(input: FileNameInput): string {
	const short = input.hash.slice(0, input.shortLength ?? 8);
	const date = input.issueDate ? safeName(input.issueDate, 10) : 'undated';
	return `${date}_${safeName(input.invoiceNumber)}_${safeName(input.format)}_${short}.${input.extension ?? extensionFor(input.format)}`;
}
