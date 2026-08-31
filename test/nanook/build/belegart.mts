/**
 * Matrix Belegart — what becomes of a document type under a printed sign.
 *
 *   rows     `fields.documentType`: the five API-relevant classes plus
 *            `unbekannt` (a string that is no API type) and `fehlt` (no key)
 *   columns  the printed sign: positiv · negativ · kein Gesamtbetrag
 *   base     `ref::AssembleInvoice::OK_1` — the standard invoice of the decision
 *            table (Musterfirma → Beispiel Kunde AG, 2.050,00 + 389,50 = 2.439,50);
 *            the columns vary its amounts, the rows set the type on top
 *
 * Every cell is what `shared/assemble.ts` does TODAY (jest pins the same
 * rules in test/assemble-types.test.ts). One cell is open: `partial × negativ`
 * — the code keeps the negative amounts without a DOCUMENT_TYPE_AMBIGUOUS
 * warning; whether that is the intended behaviour is Patrick's decision, so
 * the cell counts as luecke, not as green (and not as defect).
 */
import type { Matrix } from './modell.mjs';

const BASIS = 'ref::AssembleInvoice::OK_1';

const OK = 'angenommen; fehler::keine';
const BRUTTO = 'feld::invoice.total=2439.5';
const BEZUG = 'warnung::PDF2INV_REFERENCE_MISSING';
const TYP = 'warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS';
const NUR_DIESE = 'keine weiteren warnungen';
const KEINE = 'warnung::keine';
/** the sign was flipped: the first line is 10 × 150,00 again */
const POSITIV_GEDREHT = 'feld::invoice.items[0].quantity=10';

const zelle = (...teile: string[]) => teile.join('; ');

export const BELEGART: Matrix = {
	blatt: 'Belegart',
	zeilenTitel: 'fields.documentType — die Aktion: der Typ wird gesetzt',
	spaltenTitel: 'gedrucktes Vorzeichen — der Aufbau: OK_1 aus AssembleInvoice mit diesen Betraegen',
	spalten: [
		{
			name: 'positiv',
			kurz: 'pos',
			generator: BASIS,
			beschreibung: 'Betraege wie gedruckt: 2.050,00 + 389,50 = 2.439,50',
		},
		{
			name: 'negativ',
			kurz: 'neg',
			generator: `${BASIS}; items=marke::positionen19negativ; subtotal=zahl::-2050; taxAmount=zahl::-389.5; taxBreakdown=marke::steuerzeile19negativ; total=zahl::-2439.5`,
			beschreibung: 'dieselben Betraege negativ gedruckt (Storno-Layout)',
		},
		{
			name: 'kein Gesamtbetrag',
			kurz: 'ohne',
			generator: `${BASIS}; subtotal=gen::blank; taxAmount=gen::blank; taxBreakdown=gen::blank; total=gen::blank`,
			beschreibung: 'nur Positionen gelesen — kein Netto, keine USt-Zeile, kein Brutto',
		},
	],
	zeilen: [
		{
			name: 'invoice',
			kurz: 'inv',
			generator: 'documentType=invoice',
			beschreibung: 'Rechnung (380)',
		},
		{
			name: 'credit_note',
			kurz: 'cn',
			generator: 'documentType=credit_note',
			beschreibung: 'Gutschrift (381) — der Typ traegt das Vorzeichen (BR-27)',
		},
		{
			name: 'correction',
			kurz: 'corr',
			generator: 'documentType=correction',
			beschreibung: 'Rechnungskorrektur (384) — Betraege bleiben wie gedruckt',
		},
		{
			name: 'partial',
			kurz: 'part',
			generator: 'documentType=partial',
			beschreibung: 'Abschlagsrechnung (326)',
		},
		{
			name: 'unbekannt',
			kurz: 'unbek',
			generator: 'documentType=storno',
			beschreibung: '„storno" ist kein API-Typ — aus den Betraegen aufgeloest, Warnung',
		},
		{
			name: 'fehlt',
			kurz: 'fehlt',
			generator: 'documentType=gen::blank',
			beschreibung: 'kein documentType im fields JSON — aus den Betraegen aufgeloest, ohne Warnung',
		},
	],
	zellen: [
		// invoice
		[
			zelle(OK, 'typ::invoice', KEINE, BRUTTO),
			zelle(OK, 'typ::credit_note', TYP, BEZUG, NUR_DIESE, BRUTTO, POSITIV_GEDREHT),
			zelle(OK, 'typ::invoice', KEINE, 'feld::invoice.subtotal=2050', BRUTTO),
		],
		// credit_note — printed positive stays positive, printed negative is turned (BR-27), no warning either way
		[
			zelle(OK, 'typ::credit_note', BEZUG, NUR_DIESE, BRUTTO, POSITIV_GEDREHT),
			zelle(OK, 'typ::credit_note', BEZUG, NUR_DIESE, `${TYP}: nein`, BRUTTO, POSITIV_GEDREHT),
			zelle(OK, 'typ::credit_note', BEZUG, NUR_DIESE, BRUTTO),
		],
		// correction — 384 is the corrected document, not its reversal: amounts as printed, a negative one is flagged
		[
			zelle(OK, 'typ::correction', BEZUG, NUR_DIESE, BRUTTO),
			zelle(
				OK,
				'typ::correction',
				TYP,
				BEZUG,
				NUR_DIESE,
				'feld::invoice.total=-2439.5',
				'feld::invoice.items[0].quantity=-10',
			),
			zelle(OK, 'typ::correction', BEZUG, NUR_DIESE, BRUTTO),
		],
		// partial
		[
			zelle(OK, 'typ::partial', KEINE, BRUTTO),
			'offen:SOLL offen — negativer Beleg unter Typ partial: Warnung? Vorzeichen? (Frage an Patrick, 2026-08-30)',
			zelle(OK, 'typ::partial', KEINE, BRUTTO),
		],
		// unbekannt — the string is reported, the type comes from the sign
		[
			zelle(OK, 'typ::invoice', TYP, NUR_DIESE, BRUTTO),
			zelle(OK, 'typ::credit_note', TYP, BEZUG, NUR_DIESE, BRUTTO),
			zelle(OK, 'typ::invoice', TYP, NUR_DIESE, BRUTTO),
		],
		// fehlt — the type comes from the sign, silently (`auto`)
		[
			zelle(OK, 'typ::invoice', KEINE, BRUTTO),
			zelle(OK, 'typ::credit_note', BEZUG, NUR_DIESE, BRUTTO, POSITIV_GEDREHT),
			zelle(OK, 'typ::invoice', KEINE, BRUTTO),
		],
	],
};
