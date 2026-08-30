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
export declare function cleanText(s: unknown): string;
/** PDF date "D:20260714103000+02'00'" or XMP ISO → ISO-8601, else null. */
export declare function parsePdfDate(value: unknown): string | null;
/** Accepts a string, an array of strings, or an array of `{ text }` objects. */
export declare function toPageStrings(input: unknown): string[];
export declare function normalizeText(input: unknown, options?: NormalizeOptions): NormalizeResult;
//# sourceMappingURL=normalize.d.ts.map