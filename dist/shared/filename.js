"use strict";
/** File names that survive every file system and mail gateway. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.safeName = safeName;
exports.extensionFor = extensionFor;
exports.buildFileName = buildFileName;
function safeName(value, maxLength = 60) {
    const s = String(value ?? '')
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, maxLength);
    return s || 'unnamed';
}
const EXTENSION_BY_MIME = {
    'application/pdf': 'pdf',
    'application/xml': 'xml',
    'text/xml': 'xml',
    'application/json': 'json',
};
/** pdf for PDF-carrying formats (zugferd, facturx, pdf), xml for everything else. */
function extensionFor(format, mimeType) {
    if (mimeType && EXTENSION_BY_MIME[mimeType])
        return EXTENSION_BY_MIME[mimeType];
    const f = String(format ?? '').toLowerCase();
    return /zugferd|factur|pdf/.test(f) ? 'pdf' : 'xml';
}
/** `2026-07-14_RE-2026-0042_zugferd_02448127.pdf` */
function buildFileName(input) {
    const short = input.hash.slice(0, input.shortLength ?? 8);
    const date = input.issueDate ? safeName(input.issueDate, 10) : 'undated';
    return `${date}_${safeName(input.invoiceNumber)}_${safeName(input.format)}_${short}.${input.extension ?? extensionFor(input.format)}`;
}
//# sourceMappingURL=filename.js.map