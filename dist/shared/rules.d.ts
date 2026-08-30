/**
 * Rule set (DSL v0) for rule-based field extraction from document text.
 *
 * A rule set is data, not code: one JSON per document layout. It says where
 * a value sits (a label, a line pattern, a block between two markers), how to
 * read it (`transform`), and whether the document is unusable without it
 * (`required`). Contract: a rule that does not match yields `null` — never a
 * guess — and the field name lands in `missing[]`.
 *
 * Deliberately not in v0: column coordinates, multi-column layouts, OCR.
 */
import { type DocumentType } from './document-types';
import { type TransformName } from './transforms-de';
export type Occurrence = 'first' | 'last';
export type FieldScope = 'line' | 'text';
export interface FieldRule {
    /** Regular expression; the value is the named group `v`, else group 1, else the whole match. */
    pattern?: string;
    /** Literal label; shorthand for `^\s*<label>\s*:?\s*(?<v>.+?)\s*$` on a single line. */
    anchor?: string;
    /** Extra RegExp flags, e.g. "i". */
    flags?: string;
    transform?: TransformName;
    required?: boolean;
    /** Which match wins when several lines match. Default: first. */
    occurrence?: Occurrence;
    /** `line` (default): the pattern is tested line by line. `text`: against the whole unit text (multiline). */
    scope?: FieldScope;
}
export interface BlockRule {
    /** Pattern of the line that opens the block (the line itself is not part of the block). */
    start: string;
    /** Pattern of the line that closes the block (exclusive). Optional when `maxLines` is set. */
    end?: string;
    /** Hard cap on block lines. Default 8. */
    maxLines?: number;
    flags?: string;
    /** Default `lines`. `address-de` returns a structured address. */
    transform?: 'address-de' | 'lines' | 'text';
    /** A block that is not found or stays empty lands in `missingRequired`. */
    required?: boolean;
}
export interface CollectAsRule {
    /** Description of the single collection item. */
    description: string;
    /** Name of the field that holds the stated net amount, e.g. `subtotal`. */
    amountField: string;
}
export interface ItemsRule {
    /** Line pattern with named groups: description, netAmount (required), quantity, unit, unitPrice, taxRate. */
    line: string;
    /** Lines matching any of these are never items (totals, headers). */
    exclude?: string[];
    flags?: string;
    /** When no line matches: one collection item over the stated amount. `null` disables. */
    collectAs?: CollectAsRule | null;
}
export interface NotesRule {
    /** Every line matching this pattern is appended to `notes`. */
    lines?: string;
    /** Alternatively: the lines between two markers. */
    between?: {
        start: string;
        end: string;
        maxLines?: number;
    };
    flags?: string;
}
export interface PageSplitRule {
    /** `perPage` (default): every page is a document candidate. `separator`: split the joined text at the pattern. `none`: one document. */
    mode?: 'perPage' | 'separator' | 'none';
    /** For `separator`: a pattern that starts every document (tested at line starts). */
    pattern?: string;
    /** A unit without this field is not a document (attachment, terms page) and is skipped. */
    skipWithout?: string;
    flags?: string;
}
export interface DocumentTypeMatch {
    type: DocumentType;
    /** Line pattern; the unit is of `type` when any line matches. */
    pattern: string;
    flags?: string;
}
export interface DocumentTypeRule {
    /**
     * Ordered: entries are tried in sequence over all lines, the first entry
     * with a match wins — put specific labels (Teilrechnung) before generic
     * ones (Rechnung). The legacy keys below are tried after `match`.
     */
    match?: DocumentTypeMatch[];
    /** Legacy shorthand: a unit matching this (line-wise) is a credit note. */
    creditNote?: string;
    /** Legacy shorthand: a unit matching this is an invoice (wins over `creditNote`). */
    invoice?: string;
    default?: DocumentType;
    flags?: string;
}
export interface TaxLinesRule {
    /** Line pattern with named groups: taxRate and taxAmount (required), netAmount. */
    line: string;
    /** Lines matching any of these are never tax lines. */
    exclude?: string[];
    flags?: string;
}
export interface Rules {
    version: 1;
    locale?: 'de-DE';
    pageSplit?: PageSplitRule;
    documentType?: DocumentTypeRule;
    fields: Record<string, FieldRule>;
    blocks?: Record<string, BlockRule>;
    items?: ItemsRule;
    /** Printed VAT breakdown lines ("USt 19 % … 389,50 EUR") → `fields.taxBreakdown`. */
    taxLines?: TaxLinesRule;
    notes?: NotesRule;
}
export declare class RulesError extends Error {
    readonly path: string;
    constructor(path: string, message: string);
}
export interface CompiledField {
    name: string;
    regex: RegExp;
    transform: TransformName;
    required: boolean;
    occurrence: Occurrence;
    scope: FieldScope;
}
export interface CompiledBlock {
    name: string;
    start: RegExp;
    end: RegExp | null;
    maxLines: number;
    transform: 'address-de' | 'lines' | 'text';
    required: boolean;
}
export interface CompiledItems {
    line: RegExp;
    exclude: RegExp[];
    collectAs: CollectAsRule | null;
}
export interface CompiledNotes {
    lines: RegExp | null;
    between: {
        start: RegExp;
        end: RegExp;
        maxLines: number;
    } | null;
}
export interface CompiledDocumentTypeMatch {
    type: DocumentType;
    regex: RegExp;
}
export interface CompiledTaxLines {
    line: RegExp;
    exclude: RegExp[];
}
export interface CompiledRules {
    source: Rules;
    pageSplit: {
        mode: 'perPage' | 'separator' | 'none';
        pattern: RegExp | null;
        skipWithout: string | null;
    };
    documentType: {
        /** In priority order; the legacy `invoice`/`creditNote` patterns come last. */
        match: CompiledDocumentTypeMatch[];
        default: DocumentType;
    };
    fields: CompiledField[];
    blocks: CompiledBlock[];
    items: CompiledItems | null;
    taxLines: CompiledTaxLines | null;
    notes: CompiledNotes | null;
    /** Patterns that only compiled without the `u` flag (kept as information for the caller). */
    warnings: string[];
}
/** Accepts a JSON string or an object; throws RulesError with the reason. */
export declare function parseRules(input: unknown): Rules;
export declare function compileRules(rules: Rules): CompiledRules;
/** Parse + compile in one step. */
export declare function loadRules(input: unknown): CompiledRules;
//# sourceMappingURL=rules.d.ts.map