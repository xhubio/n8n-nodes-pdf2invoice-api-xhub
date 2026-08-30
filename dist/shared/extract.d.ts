/**
 * Rule-based extraction: pages of text + compiled rules → documents.
 *
 * No language model. Documents that come out of Word/Excel templates look
 * the same every time, so a handful of patterns read them reliably: same
 * text in, same result out, nothing to pay per document, no external
 * service. A rule that cannot find a field returns `null`. It never guesses.
 */
import type { DocumentType } from './document-types';
import type { CompiledRules } from './rules';
export interface ExtractedItem {
    position: number;
    description: string;
    quantity: number;
    /** Unit code when the line pattern captured one — Assemble Invoice applies its default otherwise. */
    unit: string | null;
    unitPrice: number | null;
    netAmount: number | null;
    taxRate: number | null;
}
/** One printed VAT line — rate, net base (when printed) and tax — as on the document. */
export interface TaxBreakdownLine {
    taxRate: number;
    netAmount: number | null;
    taxAmount: number;
}
export interface ExtractedDocument {
    document: {
        /** 1-based index of the document within the input. */
        index: number;
        /** 1-based page range [from, to]. */
        pageRange: [number, number];
        type: DocumentType;
    };
    /** Field values by rule name; blocks and `items`/`notes` land here as well. */
    fields: Record<string, unknown>;
    /** Names of rules that did not match (required ones first). */
    missing: string[];
    warnings: string[];
}
export interface TextUnit {
    text: string;
    pageRange: [number, number];
}
/** Split pages into document candidates according to `pageSplit`. */
export declare function splitUnits(pages: string[], rules: CompiledRules): TextUnit[];
/** Extract all documents from the given pages. Units without the `skipWithout` field are dropped. */
export declare function extractDocuments(pages: string[], rules: CompiledRules): ExtractedDocument[];
/** Names of required fields that are missing in a document. */
export declare function missingRequired(doc: ExtractedDocument, rules: CompiledRules): string[];
//# sourceMappingURL=extract.d.ts.map