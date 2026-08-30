/**
 * Bundled rule sets — anonymised example layouts, not customer rules.
 * `generic-invoice-de`: label/value invoice with one line item per line.
 * `generic-credit-note-de`: credit note with reduced VAT and a single
 * collection item over the stated net amount.
 */
import type { Rules } from '../rules';
import genericInvoiceDe from './generic-invoice-de.json';
import genericCreditNoteDe from './generic-credit-note-de.json';

export const PRESETS: Record<string, Rules> = {
	'generic-invoice-de': genericInvoiceDe as unknown as Rules,
	'generic-credit-note-de': genericCreditNoteDe as unknown as Rules,
};

export const PRESET_NAMES = Object.keys(PRESETS);

export function getPreset(name: string): Rules {
	const preset = PRESETS[name];
	if (!preset)
		throw new Error(`Unknown preset "${name}". Known presets: ${PRESET_NAMES.join(', ')}.`);
	return structuredClone(preset);
}
