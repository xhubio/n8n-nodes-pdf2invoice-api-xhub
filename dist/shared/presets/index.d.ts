/**
 * Bundled rule sets — anonymised example layouts, not customer rules.
 * `generic-invoice-de`: label/value invoice with one line item per line.
 * `generic-credit-note-de`: credit note with reduced VAT and a single
 * collection item over the stated net amount.
 * `generic-partial-invoice-de`: partial invoice (326) with prepaid instalments
 * and amount due; construction codes 875–877 go into documentType.match.
 * `generic-correction-de`: corrected invoice (384) with the referenced
 * invoice; a Storno lands as credit note (381).
 */
import type { Rules } from '../rules';
export declare const PRESETS: Record<string, Rules>;
export declare const PRESET_NAMES: string[];
export declare function getPreset(name: string): Rules;
//# sourceMappingURL=index.d.ts.map