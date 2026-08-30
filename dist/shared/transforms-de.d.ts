/**
 * Value transforms for German-style documents (de-DE locale).
 *
 * Every transform returns `null` when it cannot read its input. Nothing here
 * guesses: a number that does not parse is `null`, not `0`; a date that does
 * not match is `null`, not "today". Missing values surface by name downstream.
 */
export declare const MONTHS: Record<string, number>;
export declare const COUNTRIES: Record<string, string>;
/** Trimmed string or `null` for empty/absent input. */
export declare function textValue(value: unknown): string | null;
/** All whitespace removed — for identifiers that pdf text layers split ("RE- 2026 -0042"). */
export declare function idValue(value: unknown): string | null;
/**
 * "1.500,00" → 1500 · "1,500.00" → 1500 · "-1.991,11" → -1991.11 · "12,5" → 12.5
 * The decimal separator is the last `.` or `,` followed by one or two digits;
 * every other separator is a thousands separator.
 */
export declare function parseNumberDe(value: unknown): number | null;
/** "14.07.2026" · "14. Juli 2026" · "14 Juli 2026" · "2026-07-14" → "2026-07-14" */
export declare function parseDateDe(value: unknown): string | null;
export interface Period {
    start: string;
    end: string;
}
/**
 * "01.07.2026 – 31.07.2026" · "1. Juli 2026 bis 31. Juli 2026" · "Juli 2026" ·
 * "07/2026" · "07.2026" · "2026-07" → { start, end }. A single date is a
 * one-day period. A separator without a second date (pdf.js broke the line)
 * yields null — the end is never guessed.
 */
export declare function parsePeriodDe(value: unknown): Period | null;
/** "DE 123 456 789" → "DE123456789"; anything that is not a VAT id shape → null. */
export declare function normalizeVatId(value: unknown): string | null;
/** "DE02 1203 0000 0000 2020 51" → "DE02120300000000202051"; wrong shape → null. */
export declare function normalizeIban(value: unknown): string | null;
export interface Address {
    name: string | null;
    street: string | null;
    postalCode: string | null;
    city: string | null;
    countryCode: string;
}
/**
 * Address block lines → structured address.
 * Line 1 = name, "12345 City" line = postal code + city, everything in
 * between = street, an optional trailing country line ("Deutschland", "DE").
 */
export declare function addressFromLines(lines: unknown, defaultCountry?: string): Address;
export type TransformName = 'text' | 'id' | 'number-de' | 'date-de' | 'period-de' | 'vat-id' | 'iban' | 'address-de' | 'lines';
export declare const TRANSFORM_NAMES: TransformName[];
/** Apply a named transform to a captured value (string) or block (lines). */
export declare function applyTransform(name: TransformName | undefined, value: string | string[]): unknown;
/** Round to cents. `null` stays `null`. */
export declare function roundCents(n: number | null | undefined): number | null;
//# sourceMappingURL=transforms-de.d.ts.map