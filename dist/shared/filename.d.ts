/** File names that survive every file system and mail gateway. */
export declare function safeName(value: unknown, maxLength?: number): string;
/** pdf for PDF-carrying formats (zugferd, facturx, pdf), xml for everything else. */
export declare function extensionFor(format: string, mimeType?: string | null): string;
export interface FileNameInput {
    issueDate?: string | null;
    invoiceNumber?: string | null;
    format: string;
    hash: string;
    extension?: string;
    shortLength?: number;
}
/** `2026-07-14_RE-2026-0042_zugferd_02448127.pdf` */
export declare function buildFileName(input: FileNameInput): string;
//# sourceMappingURL=filename.d.ts.map