/**
 * Secondary data → objects. The table names CLASSES (`verkaeufer = ohne iban`);
 * this module says what each class is, built from the synthetic fixtures
 * (`test/fixtures/texts.ts` — Musterfirma GmbH / Beispiel Kunde AG).
 *
 * A new class is one line here, never a change to the table format. Unknown
 * field or class → throws: that is a table/adapter defect, not a finding.
 */
import type { AssembleDefaults, CustomerInput, SellerInput } from '../../../shared/assemble';
import { PRESET_NAMES } from '../../../shared/presets';
import { CUSTOMERS, SELLER } from '../../fixtures/texts';

type Klassen<T> = Record<string, () => T>;

export const VERKAEUFER: Klassen<SellerInput> = {
	vollstaendig: () => structuredClone(SELLER),
	'ohne iban': () => {
		const s: SellerInput = structuredClone(SELLER);
		delete s.bankAccount;
		return s;
	},
	'ohne kontakt': () => {
		const s: SellerInput = structuredClone(SELLER);
		delete s.contact;
		return s;
	},
};

export const KUNDENTABELLE: Klassen<Record<string, CustomerInput>> = {
	'mit beispiel kunde': () => structuredClone(CUSTOMERS),
	leer: () => ({}),
};

export const VORGABE: Klassen<Partial<AssembleDefaults>> = {
	standard: () => ({}),
	'ohne pflicht-referenz': () => ({ requireBuyerReference: false }),
	'toleranz 0': () => ({ tolerance: 0 }),
};

/** Field name → known class names. The builder validates every Sekundärdaten cell against this. */
export const SEKUNDAERDATEN: Record<string, readonly string[]> = {
	regelwerk: PRESET_NAMES,
	verkaeufer: Object.keys(VERKAEUFER),
	kundentabelle: Object.keys(KUNDENTABELLE),
	vorgabe: Object.keys(VORGABE),
};

export function pruefeSekundaerdatum(feld: string, klasse: string): void {
	const bekannt = SEKUNDAERDATEN[feld];
	if (!bekannt) {
		throw new Error(
			`Unbekanntes Sekundaerdatum „${feld}" — basiszustaende.ts kennt: ${Object.keys(SEKUNDAERDATEN).join(', ')}`,
		);
	}
	if (!bekannt.includes(klasse)) {
		throw new Error(
			`Unbekannte Klasse „${klasse}" fuer „${feld}" — bekannt: ${bekannt.join(' | ')}`,
		);
	}
}

export interface Basiszustand {
	regelwerk?: string;
	seller?: SellerInput;
	customers?: Record<string, CustomerInput>;
	defaults?: Partial<AssembleDefaults>;
}

/** The objects behind the chosen classes. Only what the case names is built. */
export function basiszustandFuer(sekundaer: Record<string, string>): Basiszustand {
	const out: Basiszustand = {};
	for (const [feld, klasse] of Object.entries(sekundaer)) {
		pruefeSekundaerdatum(feld, klasse);
		if (feld === 'regelwerk') out.regelwerk = klasse;
		else if (feld === 'verkaeufer') out.seller = VERKAEUFER[klasse]();
		else if (feld === 'kundentabelle') out.customers = KUNDENTABELLE[klasse]();
		else if (feld === 'vorgabe') out.defaults = VORGABE[klasse]();
	}
	return out;
}
