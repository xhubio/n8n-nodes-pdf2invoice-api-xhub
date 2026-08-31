/**
 * Scaffold: writes the tables as XLSX (read by @xhubio/nanook-table) plus a
 * `.print.txt` — the diffable, greppable text form of the same cell grid.
 *
 *   pnpm nanook:tables                  writes new tables; an existing XLSX whose
 *                                       grid already equals the model is left alone
 *   pnpm nanook:tables -- --ueberschreiben   replaces a table whose grid differs
 *
 * The refusal protects a hand-edited table (see test/nanook/README.md). The
 * comparison is over the cell grid (runner/zellraster.ts), not the bytes: an
 * XLSX carries zip timestamps and never compares equal byte-wise.
 *
 * Two layouts:
 *   <DECISION_TABLE> (ParserDecision): A name · B section type · C class / key ·
 *   D generator / value · E comment · F+ test cases. MultiRow/Tag sections read
 *   C = key, D = other, E = comment. Markers: `x` chosen · `a` preferred among
 *   several (the builder treats it like `x`) · `e` fallback / in the effect
 *   section: "must NOT happen". Sheets: AssembleInvoice (here), ExtractFields
 *   (extract-fields.mts).
 *   <MATRIX_TABLE> (ParserMatrix): geometry in runner/matrix.ts, writer in
 *   build/matrix.mts. Sheet: Belegart (belegart.mts).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { SEKUNDAERDATEN } from '../runner/basiszustaende.js';
import { OFFEN } from '../runner/luecke.js';
import { MARKEN_NAMEN } from '../runner/marken.js';
import { istBekannteWirkung } from '../runner/wirkungen.js';
import { leseRaster, rasterDigest } from '../runner/zellraster.js';
import { BELEGART } from './belegart.mjs';
import { EXTRACT_FIELDS } from './extract-fields.mjs';
import { baueMatrixAusgabe } from './matrix.mjs';
import {
	type Ausgabe,
	type Matrix,
	type Spalte,
	type Stil,
	type Tabelle,
	type Zeile,
	type Zelle,
	k,
} from './modell.mjs';

const HIER = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HIER, '..', '..', '..');
const TABELLEN = join(HIER, '..', 'tables');

// ---------------------------------------------------------------------------
//  Blatt AssembleInvoice — fields JSON pieces as classes, Sekundärdaten as base state
// ---------------------------------------------------------------------------

const OFFEN_NACHLASS = `${OFFEN}kein Feld für Nachlass je Satz (assemble.ts, Nachlass nur ein Satz)`;

const BASIS: Record<string, string> = {
	verkaeufer: 'vollstaendig',
	kundentabelle: 'mit beispiel kunde',
	vorgabe: 'standard',
	documentType: 'invoice',
	invoiceNumber: 'vorhanden',
	issueDate: 'vorhanden',
	dueDate: 'vorhanden',
	buyerAddress: 'beispiel kunde',
	items: 'ein Satz 19 %',
	subtotal: 'stimmig 2.050,00',
	taxAmount: '389,50',
	taxBreakdown: 'eine USt-Zeile 19 %',
	total: '2.439,50',
	allowanceAmount: 'fehlt',
	prepaidAmount: 'fehlt',
	amountDue: 'fehlt',
	referencedInvoiceNumber: 'fehlt',
	servicePeriod: 'Juli (Paar)',
};

const ZWEI_SAETZE: Record<string, string> = {
	subtotal: 'stimmig 1.050,00',
	taxAmount: 'fehlt',
	taxBreakdown: 'zwei USt-Zeilen 19 % und 7 %',
	total: '1.243,50',
};

/** `vorgabe` is indifferent for a negative case whose numbers are exact and whose buyer reference is present. */
const VORGABE_EGAL = { vorgabe: ['ohne pflicht-referenz', 'toleranz 0'] };

const fall = (
	name: string,
	beschreibung: string,
	aenderung: Record<string, string>,
	reaktion: Spalte['reaktion'],
	wirkungen: Spalte['wirkungen'],
	tags: string[],
	egal?: Spalte['egal'],
): Spalte => ({
	name,
	beschreibung,
	wahl: { ...BASIS, ...aenderung },
	egal,
	reaktion,
	wirkungen,
	tags,
});

export const ASSEMBLE_INVOICE: Tabelle = {
	blatt: 'AssembleInvoice',
	sektionen: [
		{
			name: 'Sekundärdaten — was es schon geben muss',
			rolle: 'sekundaer',
			felder: [
				{
					name: 'verkaeufer',
					kommentar: 'SELLER aus test/fixtures/texts.ts (basiszustaende.ts)',
					klassen: [
						k('vollstaendig', '', 'Musterfirma GmbH mit USt-IdNr, IBAN, Kontakt'),
						k('ohne iban', '', 'bankAccount fehlt → BR-DE-1'),
						k('ohne kontakt', '', 'contact fehlt → BR-DE-2'),
					],
				},
				{
					name: 'kundentabelle',
					kommentar: 'CUSTOMERS aus test/fixtures/texts.ts',
					klassen: [
						k('mit beispiel kunde', '', 'Beispiel Kunde AG mit E-Mail und Leitweg-ID'),
						k('leer', '', 'kein Eintrag → kein Empfänger, keine Käuferreferenz'),
					],
				},
				{
					name: 'vorgabe',
					kommentar: 'defaults von assembleInvoice',
					klassen: [
						k('standard', '', 'DEFAULTS: Toleranz 0,02, Käuferreferenz Pflicht'),
						k('ohne pflicht-referenz', '', 'requireBuyerReference = false'),
						k('toleranz 0', '', 'tolerance = 0'),
					],
				},
			],
		},
		{
			name: 'Primärdaten — die Felder des Belegs (fields JSON)',
			rolle: 'primaer',
			felder: [
				{
					name: 'documentType',
					kommentar: 'weitere Typen und das Vorzeichen: Matrix Belegart',
					klassen: [
						k('invoice', 'invoice', 'Rechnung (380)'),
						k('credit_note', 'credit_note', 'Gutschrift (381), positiv gedruckt'),
						k('partial', 'partial', 'Abschlagsrechnung (326)'),
						k('unbekannt', 'storno', 'kein API-Typ → aus den Beträgen aufgelöst, Warnung'),
					],
				},
				{
					name: 'invoiceNumber',
					kommentar: 'hier nicht variiert (jest: assemble.test.ts)',
					klassen: [k('vorhanden', 'RE-2026-0100', 'Belegnummer')],
				},
				{
					name: 'issueDate',
					kommentar: 'hier nicht variiert (jest: assemble.test.ts)',
					klassen: [k('vorhanden', '2026-07-14', 'ISO-Datum')],
				},
				{
					name: 'dueDate',
					kommentar: 'hier nicht variiert (jest: assemble.test.ts)',
					klassen: [k('vorhanden', '2026-08-13', '30 Tage nach Belegdatum')],
				},
				{
					name: 'buyerAddress',
					kommentar: 'strukturierte Adresse (address-de)',
					klassen: [
						k(
							'beispiel kunde',
							'marke::adresseBeispielKunde',
							'Beispiel Kunde AG, Beispielweg 5, 54321 Beispielstadt',
						),
					],
				},
				{
					name: 'items',
					kommentar: 'gelesene Positionen',
					klassen: [
						k('ein Satz 19 %', 'marke::positionen19', '3 Zeilen, netto 2.050,00'),
						k(
							'zwei Saetze mit Zeilensatz',
							'marke::positionen19und7',
							'1.000,00 zu 19 %, 50,00 zu 7 %',
						),
						k(
							'zwei Saetze ohne Zeilensatz',
							'marke::positionenOhneSteuersatz',
							'dieselben Zeilen, Satz nicht gelesen',
						),
					],
				},
				{
					name: 'subtotal',
					kommentar: 'gedruckter Nettobetrag',
					klassen: [
						k('stimmig 2.050,00', 'zahl::2050', '= Summe der Positionen'),
						k('1 ct daneben', 'zahl::2050.01', 'innerhalb der Toleranz 0,02'),
						k('5 ct daneben', 'zahl::2050.05', 'außerhalb der Toleranz'),
						k('stimmig 1.050,00', 'zahl::1050', '= Summe der Zwei-Satz-Positionen'),
					],
				},
				{
					name: 'taxAmount',
					kommentar: 'gedruckte USt (erste USt-Zeile)',
					klassen: [
						k('389,50', 'zahl::389.5', '19 % auf 2.050,00'),
						k('380,00 nach Nachlass', 'zahl::380', '19 % auf 2.000,00'),
						k('fehlt', 'gen::blank', 'nicht gelesen / zwei Sätze'),
					],
				},
				{
					name: 'taxBreakdown',
					kommentar: 'gedruckte USt-Zeilen',
					klassen: [
						k('eine USt-Zeile 19 %', 'marke::steuerzeile19', '389,50 ohne Nettobasis'),
						k(
							'zwei USt-Zeilen 19 % und 7 %',
							'marke::steuerzeilen19und7',
							'190,00 auf 1.000,00 · 3,50 auf 50,00',
						),
						k('fehlt', 'gen::blank', 'keine USt-Zeile gelesen'),
					],
				},
				{
					name: 'total',
					kommentar: 'gedruckter Gesamtbetrag',
					klassen: [
						k('2.439,50', 'zahl::2439.5', '2.050,00 + 389,50'),
						k('1.243,50', 'zahl::1243.5', '1.050,00 + 193,50'),
						k('2.380,00 nach Nachlass', 'zahl::2380', '2.000,00 + 380,00'),
					],
				},
				{
					name: 'allowanceAmount',
					kommentar: 'Nachlass auf Belegebene (BG-20)',
					klassen: [
						k('fehlt', 'gen::blank', 'kein Nachlass'),
						k('ein Satz 50,00', 'zahl::50', 'mindert die Basis des einen Satzes'),
						k('je Satz, zwei Saetze', OFFEN_NACHLASS, 'bewusste Lücke Stufe 1'),
					],
				},
				{
					name: 'prepaidAmount',
					kommentar: 'bereits gezahlt (BT-113)',
					klassen: [k('fehlt', 'gen::blank', ''), k('1.000,00', 'zahl::1000', 'Abschlag')],
				},
				{
					name: 'amountDue',
					kommentar: 'Restbetrag (BT-115) — nur geprüft, nie gesendet',
					klassen: [
						k('fehlt', 'gen::blank', ''),
						k('passend 1.439,50', 'zahl::1439.5', '2.439,50 − 1.000,00'),
						k('gleich brutto 2.439,50', 'zahl::2439.5', 'die Regel las den Brutto als Rest'),
					],
				},
				{
					name: 'referencedInvoiceNumber',
					kommentar: 'Bezug auf die Rechnung (BT-25)',
					klassen: [k('fehlt', 'gen::blank', ''), k('vorhanden', 'RE-2026-0042', '')],
				},
				{
					name: 'servicePeriod',
					kommentar: 'Leistungszeitraum (BG-14)',
					klassen: [
						k('Juli (Paar)', 'marke::zeitraumJuli', '2026-07-01 – 2026-07-31'),
						k(
							'nur Beginn',
							'marke::zeitraumNurStart',
							'Ende nicht gelesen → kein Zeitraum, kein Fehler',
						),
						k('verkehrt', 'marke::zeitraumVerkehrt', 'Ende vor Beginn'),
						k('fehlt', 'gen::blank', ''),
					],
				},
			],
		},
	],
	reaktionen: [
		{ name: 'angenommen', bedeutung: 'ok = true (kein Check der Schwere error)' },
		{ name: 'abgelehnt', bedeutung: 'ok = false' },
	],
	wirkungen: [
		'typ::invoice',
		'typ::credit_note',
		'typ::partial',
		'fehler::keine',
		'warnung::keine',
		'fehler::PDF2INV_TOTALS_MISMATCH@subtotal',
		'fehler::PDF2INV_TOTALS_MISMATCH@total',
		'fehler::PDF2INV_TOTALS_MISMATCH@amountDue',
		'fehler::PDF2INV_TAX_MISMATCH@items',
		'fehler::PDF2INV_BUYER_UNKNOWN@buyer',
		'fehler::PDF2INV_BUYER_REFERENCE_MISSING@countrySpecific.buyerReference',
		'fehler::PDF2INV_SELLER_INCOMPLETE@seller.bankAccount',
		'fehler::PDF2INV_MISSING_FIELD@servicePeriod',
		'keine weiteren fehler',
		'warnung::PDF2INV_REFERENCE_MISSING',
		'warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS',
		'keine weiteren warnungen',
		'feld::invoice.total=2439.5',
		'feld::invoice.total=1243.5',
		'feld::invoice.total=2380',
		'feld::invoice.subtotal=2050',
		'feld::invoice.subtotal=2050.01',
		'feld::invoice.taxSummary.length=1',
		'feld::invoice.taxSummary.length=2',
		'feld::invoice.taxSummary[0].taxRate=19',
		'feld::invoice.taxSummary[0].netAmount=2000',
		'feld::invoice.taxSummary[1].netAmount=50',
		'feld::invoice.servicePeriod={"start":"2026-07-01","end":"2026-07-31"}',
		'feld::invoice.servicePeriod=fehlt',
		'feld::invoice.countrySpecific.buyerReference="991-12345-67"',
		'feld::invoice.prepaidAmount=1000',
		'feld::invoice.amountDue=fehlt',
		'feld::invoice.allowancesCharges[0].amount=50',
		'feld::invoice.allowancesCharges.length=2',
		'feld::invoice.referencedInvoiceNumber=fehlt',
		'feld::invoice.paymentMethods=fehlt',
		'feld::checks.length=2',
	],
	tags: ['valid', 'negative', 'defekt', 'luecke'],
	spalten: [
		fall(
			'OK_1',
			'Rechnung, ein Satz, alles stimmig',
			{},
			'angenommen',
			[
				'typ::invoice',
				'fehler::keine',
				'warnung::keine',
				'feld::invoice.total=2439.5',
				'feld::invoice.taxSummary.length=1',
				'feld::invoice.servicePeriod={"start":"2026-07-01","end":"2026-07-31"}',
				'feld::invoice.countrySpecific.buyerReference="991-12345-67"',
			],
			['valid'],
		),
		fall(
			'summen_1ct',
			'Netto 1 ct neben der Positionssumme — Toleranz greift',
			{ subtotal: '1 ct daneben' },
			'angenommen',
			[
				'fehler::keine',
				['fehler::PDF2INV_TOTALS_MISMATCH@subtotal', 'e'],
				'feld::invoice.subtotal=2050.01',
			],
			['valid'],
		),
		fall(
			'summen_5ct',
			'Netto 5 ct daneben — Summen und Gesamtbetrag passen nicht',
			{ subtotal: '5 ct daneben' },
			'abgelehnt',
			[
				'fehler::PDF2INV_TOTALS_MISMATCH@subtotal',
				'fehler::PDF2INV_TOTALS_MISMATCH@total',
				'keine weiteren fehler',
				'warnung::keine',
			],
			['negative'],
			VORGABE_EGAL,
		),
		fall(
			'steuer_zwei_saetze_ohne_zeilensatz',
			'zwei USt-Zeilen, Positionen ohne Satz — kein Raten',
			{ ...ZWEI_SAETZE, items: 'zwei Saetze ohne Zeilensatz' },
			'abgelehnt',
			['fehler::PDF2INV_TAX_MISMATCH@items', 'keine weiteren fehler'],
			['negative'],
			VORGABE_EGAL,
		),
		fall(
			'steuer_zwei_saetze_mit',
			'zwei USt-Zeilen, Positionen nennen den Satz — eine Zeile je Satz (BR-S-09)',
			{ ...ZWEI_SAETZE, items: 'zwei Saetze mit Zeilensatz' },
			'angenommen',
			[
				'fehler::keine',
				'warnung::keine',
				'feld::invoice.taxSummary.length=2',
				'feld::invoice.taxSummary[0].taxRate=19',
				'feld::invoice.taxSummary[1].netAmount=50',
				'feld::invoice.total=1243.5',
			],
			['valid'],
		),
		fall(
			'vorauszahlung_ok',
			'Abschlagsrechnung: Brutto − gezahlt = Rest (BR-CO-16)',
			{ documentType: 'partial', prepaidAmount: '1.000,00', amountDue: 'passend 1.439,50' },
			'angenommen',
			[
				'typ::partial',
				'fehler::keine',
				'warnung::keine',
				'feld::invoice.prepaidAmount=1000',
				'feld::invoice.amountDue=fehlt',
				['fehler::PDF2INV_TOTALS_MISMATCH@amountDue', 'e'],
			],
			['valid'],
		),
		fall(
			'amountDue_gleich_brutto',
			'Rest = Brutto trotz Vorauszahlung — die Regel las den falschen Betrag',
			{ documentType: 'partial', prepaidAmount: '1.000,00', amountDue: 'gleich brutto 2.439,50' },
			'abgelehnt',
			['fehler::PDF2INV_TOTALS_MISMATCH@amountDue', 'keine weiteren fehler'],
			['negative'],
			VORGABE_EGAL,
		),
		fall(
			'nachlass_ein_satz',
			'Nachlass 50,00 auf einen Satz: Basis 2.000,00, Netto bleibt Positionssumme (BT-106)',
			{
				allowanceAmount: 'ein Satz 50,00',
				taxAmount: '380,00 nach Nachlass',
				taxBreakdown: 'fehlt',
				total: '2.380,00 nach Nachlass',
			},
			'angenommen',
			[
				'fehler::keine',
				'warnung::keine',
				'feld::invoice.allowancesCharges[0].amount=50',
				'feld::invoice.taxSummary[0].netAmount=2000',
				'feld::invoice.subtotal=2050',
				'feld::invoice.total=2380',
			],
			['valid'],
		),
		fall(
			'nachlass_zwei_saetze',
			'Nachlass je Satz bei zwei Sätzen — Stufe 1 hat dafür kein Feld',
			{
				...ZWEI_SAETZE,
				items: 'zwei Saetze mit Zeilensatz',
				allowanceAmount: 'je Satz, zwei Saetze',
			},
			'angenommen',
			['fehler::keine', 'feld::invoice.allowancesCharges.length=2'],
			['valid', 'luecke'],
		),
		fall(
			'kaeufer_unbekannt',
			'Empfänger nicht in der Kundentabelle — kein Empfänger, keine Käuferreferenz',
			{ kundentabelle: 'leer' },
			'abgelehnt',
			[
				'fehler::PDF2INV_BUYER_UNKNOWN@buyer',
				'fehler::PDF2INV_BUYER_REFERENCE_MISSING@countrySpecific.buyerReference',
				'keine weiteren fehler',
				'feld::checks.length=2',
			],
			['negative'],
			{ vorgabe: ['toleranz 0'] },
		),
		fall(
			'verkaeufer_ohne_iban',
			'Verkäufer ohne Bankverbindung — BR-DE-1',
			{ verkaeufer: 'ohne iban' },
			'abgelehnt',
			[
				'fehler::PDF2INV_SELLER_INCOMPLETE@seller.bankAccount',
				'keine weiteren fehler',
				'feld::invoice.paymentMethods=fehlt',
			],
			['negative'],
			VORGABE_EGAL,
		),
		fall(
			'zeitraum_verkehrt',
			'Leistungszeitraum endet vor dem Beginn',
			{ servicePeriod: 'verkehrt' },
			'abgelehnt',
			[
				'fehler::PDF2INV_MISSING_FIELD@servicePeriod',
				'keine weiteren fehler',
				'feld::invoice.servicePeriod=fehlt',
			],
			['negative'],
			VORGABE_EGAL,
		),
		fall(
			'gutschrift_ohne_bezug',
			'Gutschrift ohne Bezug auf die Rechnung — Warnung, kein Fehler (BT-25)',
			{ documentType: 'credit_note' },
			'angenommen',
			[
				'typ::credit_note',
				'fehler::keine',
				'warnung::PDF2INV_REFERENCE_MISSING',
				'keine weiteren warnungen',
				'feld::invoice.referencedInvoiceNumber=fehlt',
				'feld::invoice.total=2439.5',
			],
			['valid'],
		),
		fall(
			'unbekannter_typ',
			'documentType „storno" ist kein API-Typ — aus den Beträgen aufgelöst, Warnung',
			{ documentType: 'unbekannt' },
			'angenommen',
			[
				'typ::invoice',
				'fehler::keine',
				'warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS',
				'keine weiteren warnungen',
			],
			['valid'],
		),
	],
};

export const TABELLEN_DEFINITIONEN: Tabelle[] = [ASSEMBLE_INVOICE, EXTRACT_FIELDS];
export const MATRIZEN: Matrix[] = [BELEGART];

// ---------------------------------------------------------------------------
//  Validation — a table defect stops the scaffold, it never reaches the sheet
// ---------------------------------------------------------------------------

const DIREKTIVEN = ['gen::', 'zahl::', 'bool::', 'marke::'];

function pruefe(t: Tabelle): void {
	// explicit annotation: only then does TS narrow after `if (…) fehler(…)`
	const fehler: (m: string) => never = (m) => {
		throw new Error(`${t.blatt}: ${m}`);
	};
	const felder = t.sektionen.flatMap((s) => s.felder.map((f) => ({ ...f, rolle: s.rolle })));
	const namen = new Set<string>();
	for (const f of felder) {
		if (namen.has(f.name)) fehler(`Feld „${f.name}" kommt zweimal vor`);
		namen.add(f.name);
		if (!f.klassen.length) fehler(`Feld „${f.name}" hat keine Klasse`);
		const kn = new Set<string>();
		for (const kl of f.klassen) {
			if (kn.has(kl.name)) fehler(`Klasse „${kl.name}" von „${f.name}" kommt zweimal vor`);
			kn.add(kl.name);
			if (f.rolle === 'sekundaer') {
				const bekannt = SEKUNDAERDATEN[f.name];
				if (!bekannt) fehler(`Sekundaerdatum „${f.name}" kennt basiszustaende.ts nicht`);
				if (!bekannt.includes(kl.name))
					fehler(`Klasse „${kl.name}" von „${f.name}" kennt basiszustaende.ts nicht`);
				if (kl.wert)
					fehler(`Sekundaerdatum „${f.name}": Spalte D bleibt leer, die Klasse IST der Wert`);
				continue;
			}
			if (!kl.wert)
				fehler(`„${f.name}/${kl.name}": leere Zelle ist kein Wert — gen::blank fuer „fehlt"`);
			if (kl.wert.includes('::') && !DIREKTIVEN.some((d) => kl.wert.startsWith(d))) {
				fehler(`„${f.name}/${kl.name}": „${kl.wert}" — kein „::" in woertlichen Werten`);
			}
			if (kl.wert.startsWith('marke::') && !MARKEN_NAMEN.includes(kl.wert.slice(7).trim())) {
				fehler(`„${f.name}/${kl.name}": Marke „${kl.wert}" fehlt in runner/marken.ts`);
			}
		}
	}
	for (const w of t.wirkungen) {
		if (w.includes(': nein')) fehler(`Wirkung „${w}": „: nein" ist in Werten verboten`);
		if (!istBekannteWirkung(w))
			fehler(`Wirkung „${w}" ist nicht im Vokabular (runner/wirkungen.ts)`);
	}
	const spalten = new Set<string>();
	for (const s of t.spalten) {
		if (spalten.has(s.name)) fehler(`Spalte „${s.name}" kommt zweimal vor`);
		spalten.add(s.name);
		if (/-\d+$/.test(s.name)) fehler(`Spalte „${s.name}": Name darf nicht auf -<Zahl> enden`);
		let offen = false;
		for (const f of felder) {
			const wahl = s.wahl[f.name];
			if (!wahl) fehler(`Spalte „${s.name}": keine Wahl fuer „${f.name}"`);
			const kl = f.klassen.find((x) => x.name === wahl);
			if (!kl) fehler(`Spalte „${s.name}": Klasse „${wahl}" gibt es bei „${f.name}" nicht`);
			if (kl.wert.startsWith(OFFEN)) offen = true;
			for (const e of s.egal?.[f.name] ?? []) {
				if (e === wahl) fehler(`Spalte „${s.name}": „${f.name}/${e}" ist gewaehlt UND egal`);
				if (!f.klassen.some((x) => x.name === e))
					fehler(`Spalte „${s.name}": egal-Klasse „${f.name}/${e}" gibt es nicht`);
			}
		}
		for (const feld of Object.keys(s.wahl)) {
			if (!namen.has(feld)) fehler(`Spalte „${s.name}": Wahl fuer unbekanntes Feld „${feld}"`);
		}
		for (const feld of Object.keys(s.egal ?? {})) {
			if (!namen.has(feld)) fehler(`Spalte „${s.name}": egal-Feld „${feld}" gibt es nicht`);
		}
		if (!t.reaktionen.some((r) => r.name === s.reaktion))
			fehler(`Spalte „${s.name}": Reaktion „${s.reaktion}" unbekannt`);
		for (const w of s.wirkungen) {
			const name = typeof w === 'string' ? w : w[0];
			if (!t.wirkungen.includes(name))
				fehler(`Spalte „${s.name}": Wirkung „${name}" fehlt in der Zeilenliste`);
		}
		for (const tag of s.tags)
			if (!t.tags.includes(tag)) fehler(`Spalte „${s.name}": Tag „${tag}" unbekannt`);
		if (!s.tags.includes('valid') && !s.tags.includes('negative'))
			fehler(`Spalte „${s.name}": valid oder negative`);
		if (offen !== s.tags.includes('luecke')) {
			fehler(`Spalte „${s.name}": ein offen:-Wert braucht den Tag luecke — und umgekehrt`);
		}
	}
}

// ---------------------------------------------------------------------------
//  Sheet model → rows
// ---------------------------------------------------------------------------

interface Blatt {
	name: string;
	zeilen: Zeile[];
	spalten: string[];
	gesamt: number;
	abgedeckt: number;
	beschreibungen: Array<[string, string]>;
	ohneFall: Array<{ feld: string; klasse: string }>;
}

const COL_TC0 = 5;

function spaltenBuchstabe(index: number): string {
	let rest = index;
	let out = '';
	do {
		out = String.fromCharCode(65 + (rest % 26)) + out;
		rest = Math.floor(rest / 26) - 1;
	} while (rest >= 0);
	return out;
}

function baueBlatt(t: Tabelle): Blatt {
	pruefe(t);
	const zeilen: Zeile[] = [];
	const n = t.spalten.length;
	const leer = (): Zelle[] => Array<Zelle>(COL_TC0 + n).fill(undefined);
	const push = (zellen: Zelle[], stil: Stil, extra: Partial<Zeile> = {}) =>
		zeilen.push({ zellen, stil, ...extra });

	push(
		[
			'<DECISION_TABLE>',
			undefined,
			undefined,
			undefined,
			undefined,
			...t.spalten.map((s) => s.name),
		],
		'kopf',
	);
	push(
		[
			'Execute',
			'ExecuteSection',
			undefined,
			undefined,
			'Ablauf-Tabelle: jede Spalte ist ein Fall',
			...t.spalten.map(() => 'T'),
		],
		'blau',
	);
	push(
		['Multiply', 'MultiplicitySection', undefined, undefined, undefined, ...t.spalten.map(() => 1)],
		'blau',
	);

	const kopfZeilen: number[] = [];
	const zaehler: number[][] = []; // [feld][spalte] = markers counted
	const klassenJeFeld: number[] = [];
	const ohneFall: Blatt['ohneFall'] = [];

	for (const sektion of t.sektionen) {
		push(
			[
				sektion.name,
				'FieldSection',
				undefined,
				undefined,
				sektion.rolle === 'sekundaer' ? 'Basiszustand (Klasse = Wert)' : 'Eingabe',
			],
			'blau',
		);
		for (const feld of sektion.felder) {
			const kopf = zeilen.length;
			kopfZeilen.push(kopf);
			push([feld.name, 'FieldSubSection', undefined, undefined, feld.kommentar], 'blau');
			const erste = zeilen.length;
			const proSpalte = Array<number>(n).fill(0);
			for (const kl of feld.klassen) {
				const marker = t.spalten.map((s, i) => {
					const egal = s.egal?.[feld.name] ?? [];
					let m = '';
					if (s.wahl[feld.name] === kl.name) m = egal.length ? 'a' : 'x';
					else if (egal.includes(kl.name)) m = 'e';
					if (m) proSpalte[i] += 1;
					return m || undefined;
				});
				if (!t.spalten.some((s) => s.wahl[feld.name] === kl.name))
					ohneFall.push({ feld: feld.name, klasse: kl.name });
				push(
					[
						undefined,
						undefined,
						kl.name,
						kl.wert || undefined,
						kl.kommentar || undefined,
						...marker,
					],
					'daten',
				);
			}
			const letzte = zeilen.length - 1;
			zaehler.push(proSpalte);
			klassenJeFeld.push(feld.klassen.length);
			const z = zeilen[kopf];
			z.zellen[2] = { formula: `COUNTA(C${erste + 1}:C${letzte + 1})` };
			for (let i = 0; i < n; i++) {
				const L = spaltenBuchstabe(COL_TC0 + i);
				z.zellen[COL_TC0 + i] = { formula: `COUNTA(${L}${erste + 1}:${L}${letzte + 1})` };
			}
			z.text = leer().map(() => '') as string[];
			z.text[2] = String(feld.klassen.length);
			for (let i = 0; i < n; i++) z.text[COL_TC0 + i] = String(proSpalte[i]);
		}
	}

	const gesamt = klassenJeFeld.reduce((a, b) => a * b, 1);
	const jeSpalte = t.spalten.map((_s, i) => zaehler.reduce((a, z) => a * z[i], 1));
	const abgedeckt = jeSpalte.reduce((a, b) => a + b, 0);
	const s = zeilen.length;
	const letzteL = spaltenBuchstabe(COL_TC0 + n - 1);
	push(
		[
			'Summary',
			'SummarySection',
			{ formula: kopfZeilen.map((r) => `C${r + 1}`).join('*') },
			{ formula: `E${s + 1}/C${s + 1}` },
			{ formula: `SUM(F${s + 1}:${letzteL}${s + 1})` },
			...t.spalten.map((_c, i) => ({
				formula: kopfZeilen.map((r) => `${spaltenBuchstabe(COL_TC0 + i)}${r + 1}`).join('*'),
			})),
		],
		'summe',
		{
			prozent: [3],
			text: [
				'Summary',
				'SummarySection',
				String(gesamt),
				`${((abgedeckt / gesamt) * 100).toFixed(2)} %`,
				String(abgedeckt),
				...jeSpalte.map(String),
			],
		},
	);

	push(['Reaktion', 'MultiRowSection', undefined, undefined, 'genau ein x je Spalte'], 'gruen');
	for (const r of t.reaktionen) {
		push(
			[
				undefined,
				undefined,
				r.name,
				r.bedeutung,
				undefined,
				...t.spalten.map((c) => (c.reaktion === r.name ? 'x' : undefined)),
			],
			'daten',
		);
	}

	push(
		[
			'Erwartete Wirkung',
			'MultiRowSection',
			undefined,
			undefined,
			'x = tritt ein · e = tritt NICHT ein („: nein")',
		],
		'gruen',
	);
	for (const w of t.wirkungen) {
		const marker = t.spalten.map((c) => {
			const eintrag = c.wirkungen.find((x) => (typeof x === 'string' ? x : x[0]) === w);
			return eintrag === undefined ? undefined : typeof eintrag === 'string' ? 'x' : 'e';
		});
		push([undefined, undefined, w, undefined, undefined, ...marker], 'daten');
	}

	push(
		[
			'Kategorie',
			'TagSection',
			undefined,
			undefined,
			'valid/negative je Spalte · defekt = bekannter Defekt (bleibt rot) · luecke = offen:',
		],
		'gruen',
	);
	for (const tag of t.tags) {
		push(
			[
				undefined,
				undefined,
				tag,
				undefined,
				undefined,
				...t.spalten.map((c) => (c.tags.includes(tag) ? 'x' : undefined)),
			],
			'daten',
		);
	}
	push(
		[
			undefined,
			undefined,
			'beschreibung',
			undefined,
			undefined,
			...t.spalten.map((c) => c.beschreibung),
		],
		'daten',
	);
	push(['<END>'], 'ende');

	return {
		name: t.blatt,
		zeilen,
		spalten: t.spalten.map((c) => c.name),
		gesamt,
		abgedeckt,
		beschreibungen: t.spalten.map((c) => [c.name, c.beschreibung]),
		ohneFall,
	};
}

// ---------------------------------------------------------------------------
//  Excel
// ---------------------------------------------------------------------------

const STILE: Record<Stil, { fill?: string; font?: string; bold?: boolean }> = {
	kopf: { fill: 'FF0070C0', font: 'FFFFFFFF', bold: true },
	blau: { fill: 'FF4472C4', font: 'FFFFFFFF' },
	daten: {},
	summe: { fill: 'FF00B050', font: 'FFFFFFFF', bold: true },
	gruen: { fill: 'FF00B050', font: 'FFFFFFFF', bold: true },
	ende: { fill: 'FF4472C4', font: 'FFFFFFFF' },
};

/** Fixed creation time — a moving clock would make every run a diff. */
const ERSTELLT = new Date(Date.UTC(2026, 7, 30));

async function schreibeMappe(blaetter: Ausgabe[]): Promise<Buffer> {
	const wb = new ExcelJS.Workbook();
	wb.creator = 'test/nanook/build/tabellen.mts';
	wb.created = ERSTELLT;
	wb.modified = ERSTELLT;
	for (const b of blaetter) {
		const ws = wb.addWorksheet(b.name);
		b.breiten.forEach((w, i) => (ws.getColumn(i + 1).width = w));
		const breite = b.breiten.length;
		b.zeilen.forEach((z, r) => {
			const row = ws.getRow(r + 1);
			z.zellen.forEach((v, c) => {
				if (v !== undefined) row.getCell(c + 1).value = v as ExcelJS.CellValue;
			});
			const stil = STILE[z.stil];
			for (let c = 0; c < breite; c++) {
				const cell = row.getCell(c + 1);
				// fresh style objects per cell — exceljs shares style objects between cells otherwise
				if (stil.fill)
					cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stil.fill } };
				if (stil.font || stil.bold)
					cell.font = { color: { argb: stil.font ?? 'FF000000' }, bold: stil.bold === true };
				if (b.zentriertAb !== undefined && c >= b.zentriertAb)
					cell.alignment = { horizontal: 'center', vertical: 'middle' };
				if (z.prozent?.includes(c)) cell.numFmt = '0.00%';
				else if (z.stil === 'summe') cell.numFmt = '#,##0';
			}
			row.commit();
		});
	}
	return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------------------------------------------------------------------------
//  Print — the diffable text form of a decision table
// ---------------------------------------------------------------------------

function zellText(v: Zelle): string {
	if (v === undefined) return '';
	if (typeof v === 'object') return `=${v.formula}`;
	return String(v);
}

function mitte(s: string, w: number): string {
	const l = Math.floor((w - s.length) / 2);
	return ' '.repeat(Math.max(0, l)) + s + ' '.repeat(Math.max(0, w - s.length - l));
}

function drucke(b: Blatt, quelle: string): string {
	const out: string[] = [];
	out.push(`Tabelle ${b.name} — erzeugt von ${quelle}`);
	out.push(
		'Nicht von Hand bearbeiten; ein Handedit ist ein dokumentiertes Ereignis (test/nanook/README.md).',
	);
	out.push(
		'Marker: x=gewaehlt a=bevorzugt e=Rueckfall (in der Wirkung: tritt NICHT ein). Zahlen in FieldSubSection- und Summary-Zeilen sind die ausgerechneten Formeln.',
	);
	out.push('');
	out.push('='.repeat(100));
	out.push(
		`Blatt ${b.name} — ${b.spalten.length} Faelle, Kombinationen ${b.gesamt}, abgedeckt ${b.abgedeckt} (${((b.abgedeckt / b.gesamt) * 100).toFixed(2)} %)`,
	);
	out.push('='.repeat(100));
	// case columns are numbered in the grid (#1 … #n) and listed below — the
	// names are long, and a 300-character line is neither readable nor diffable
	const breite = COL_TC0 + b.spalten.length;
	const kopf = [
		'Name',
		'Section',
		'Klasse / Key',
		'Wert / Direktive',
		'Kommentar',
		...b.spalten.map((_s, i) => `#${i + 1}`),
	];
	const zeilen = b.zeilen.map((z, r) => {
		const zellen: string[] = [];
		const nummeriert = r === 0 || z.zellen[2] === 'beschreibung';
		for (let c = 0; c < breite; c++) {
			zellen.push(
				c >= COL_TC0 && nummeriert
					? r === 0
						? `#${c - COL_TC0 + 1}`
						: ''
					: (z.text?.[c] ?? zellText(z.zellen[c])),
			);
		}
		return zellen;
	});
	const alle = [kopf, ...zeilen];
	const w = kopf.map((_k, c) => Math.max(...alle.map((z) => (z[c] ?? '').length)));
	for (const z of alle) {
		const line = z
			.map((cell, c) => (c >= COL_TC0 ? mitte(cell, w[c]) : cell.padEnd(w[c])))
			.join(' | ')
			.trimEnd();
		out.push(line);
		if (z === kopf) out.push('-'.repeat(Math.min(line.length, 200)));
	}
	out.push('');
	out.push('Faelle (Spalte: Name — beschreibung):');
	b.beschreibungen.forEach(([name, text], i) => out.push(`  #${i + 1} ${name} — ${text}`));
	out.push('');
	out.push('Klassen ohne eigenen Fall (kein x/a in einer Spalte) — das Abdeckungs-Register:');
	if (!b.ohneFall.length) out.push('  keine');
	const jeFeld = new Map<string, string[]>();
	for (const o of b.ohneFall) jeFeld.set(o.feld, [...(jeFeld.get(o.feld) ?? []), o.klasse]);
	for (const [feld, klassen] of jeFeld) out.push(`  ${feld}: ${klassen.join(' · ')}`);
	out.push('');
	return `${out.join('\n')}\n`;
}

function zuAusgabe(t: Tabelle, quelle: string): Ausgabe {
	const blatt = baueBlatt(t);
	return {
		name: blatt.name,
		zeilen: blatt.zeilen,
		breiten: [25, 20, 34, 40, 44, ...blatt.spalten.map(() => 9)],
		zentriertAb: COL_TC0,
		deckung: `${blatt.spalten.length} Faelle, Deckung ${blatt.abgedeckt}/${blatt.gesamt} (${((blatt.abgedeckt / blatt.gesamt) * 100).toFixed(2)} %)`,
		ohneFall: blatt.ohneFall,
		text: drucke(blatt, quelle),
	};
}

// ---------------------------------------------------------------------------
//  main
// ---------------------------------------------------------------------------

async function main(argv: string[]): Promise<void> {
	const ueberschreiben = argv.includes('--ueberschreiben');
	mkdirSync(TABELLEN, { recursive: true });
	const quelle = relative(ROOT, fileURLToPath(import.meta.url));
	let verweigert = false;

	const ausgaben = [
		...TABELLEN_DEFINITIONEN.map((t) => zuAusgabe(t, quelle)),
		...MATRIZEN.map((m) => baueMatrixAusgabe(m, quelle)),
	];
	const namen = new Set<string>();
	for (const a of ausgaben) {
		if (namen.has(a.name)) throw new Error(`Blatt „${a.name}" ist zweimal definiert`);
		namen.add(a.name);
	}

	for (const blatt of ausgaben) {
		const xlsx = join(TABELLEN, `${blatt.name}.xlsx`);
		const txt = join(TABELLEN, `${blatt.name}.print.txt`);
		const neu = await schreibeMappe([blatt]);
		const neuerDigest = rasterDigest(await leseRaster(neu, blatt.name));
		const rel = relative(ROOT, xlsx);

		if (existsSync(xlsx)) {
			const alterDigest = rasterDigest(await leseRaster(xlsx, blatt.name));
			if (alterDigest === neuerDigest) {
				console.log(
					`${rel}: unveraendert (Digest ${neuerDigest.slice(0, 12)}…) — ${blatt.deckung}`,
				);
			} else if (!ueberschreiben) {
				console.error(
					`${rel}: die Tabelle weicht vom Scaffold ab (Digest ${alterDigest.slice(0, 12)}… statt ${neuerDigest.slice(0, 12)}…). ` +
						'Nicht ueberschrieben — ist sie von Hand bearbeitet? Sonst: pnpm nanook:tables -- --ueberschreiben',
				);
				verweigert = true;
				continue;
			} else {
				writeFileSync(xlsx, neu);
				console.log(
					`${rel}: ueberschrieben (Digest ${neuerDigest.slice(0, 12)}…) — ${blatt.deckung}`,
				);
			}
		} else {
			writeFileSync(xlsx, neu);
			console.log(`${rel}: geschrieben (Digest ${neuerDigest.slice(0, 12)}…) — ${blatt.deckung}`);
		}
		writeFileSync(txt, blatt.text, 'utf8');
		console.log(`${relative(ROOT, txt)}: Textfassung geschrieben`);
		if (blatt.ohneFall.length) {
			console.log(
				`  Klassen ohne eigenen Fall: ${blatt.ohneFall.map((o) => `${o.feld}/${o.klasse}`).join(', ')}`,
			);
		}
	}
	if (verweigert) process.exit(1);
}

main(process.argv.slice(2)).catch((e) => {
	console.error(e instanceof Error ? e.message : e);
	process.exit(1);
});
