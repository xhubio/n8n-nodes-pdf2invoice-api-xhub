/**
 * Bundled rule sets — anonymised example layouts, not customer rules.
 * `generic-invoice-de`: label/value invoice with one line item per line.
 * `generic-credit-note-de`: credit note with reduced VAT and a single
 * collection item over the stated net amount.
 */
import type { Rules } from '../rules';
export declare const PRESETS: Record<string, Rules>;
export declare const PRESET_NAMES: string[];
export declare function getPreset(name: string): Rules;
//# sourceMappingURL=index.d.ts.map