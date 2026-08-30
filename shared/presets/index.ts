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
import genericInvoiceDe from './generic-invoice-de.json';
import genericCreditNoteDe from './generic-credit-note-de.json';
import genericPartialInvoiceDe from './generic-partial-invoice-de.json';
import genericCorrectionDe from './generic-correction-de.json';

export const PRESETS: Record<string, Rules> = {
	'generic-invoice-de': genericInvoiceDe as unknown as Rules,
	'generic-credit-note-de': genericCreditNoteDe as unknown as Rules,
	'generic-partial-invoice-de': genericPartialInvoiceDe as unknown as Rules,
	'generic-correction-de': genericCorrectionDe as unknown as Rules,
};

export const PRESET_NAMES = Object.keys(PRESETS);

export function getPreset(name: string): Rules {
	const preset = PRESETS[name];
	if (!preset)
		throw new Error(`Unknown preset "${name}". Known presets: ${PRESET_NAMES.join(', ')}.`);
	return structuredClone(preset);
}
