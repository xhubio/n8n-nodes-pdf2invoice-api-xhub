/**
 * The catalogue of marks — `marke::<name>` in a table cell resolves to one of
 * these values (deep-cloned per case). Objects and arrays for Assemble
 * (fields JSON pieces), multi-line text blocks for Extract (an array of
 * printed lines — the adapter joins them with `\n`).
 *
 * Names say what is printed on the document, not how it is stored. Keep the
 * catalogue small: a mark that only one column uses is better as a literal.
 * No customer data — Musterfirma GmbH / Beispiel Kunde AG only.
 */
import type { ExtractedItem, TaxBreakdownLine } from '../../../shared/extract';

const position = (
	description: string,
	netAmount: number,
	taxRate: number | null,
	quantity = 1,
	unitPrice: number | null = null,
): ExtractedItem => ({
	position: 0,
	description,
	quantity,
	unit: null,
	unitPrice,
	netAmount,
	taxRate,
});

const ustZeile = (
	taxRate: number,
	netAmount: number | null,
	taxAmount: number,
): TaxBreakdownLine => ({ taxRate, netAmount, taxAmount });

export const MARKEN: Record<string, unknown> = {
	// ---- Positionen (fields.items) ------------------------------------------------
	/** Three lines at 19 %: Beratung 10 × 150, Reisekosten 250, Dokumentation 3 × 100 → net 2.050,00. */
	positionen19: [
		position('Beratung Juli 2026', 1500, 19, 10, 150),
		position('Reisekosten', 250, 19),
		position('Dokumentation', 300, 19, 3, 100),
	],
	/** Two lines naming their rate: Beratung 1.000,00 (19 %), Fachbuch 50,00 (7 %) → net 1.050,00. */
	positionen19und7: [position('Beratung Juli 2026', 1000, 19), position('Fachbuch', 50, 7)],
	/** The same two lines without a rate — the line pattern captured none. */
	positionenOhneSteuersatz: [
		position('Beratung Juli 2026', 1000, null),
		position('Fachbuch', 50, null),
	],
	/** The three lines of `positionen19` printed negative (Storno layout): quantity and amount carry the minus, as extract reads them. */
	positionen19negativ: [
		position('Beratung Juli 2026', -1500, 19, -10, 150),
		position('Reisekosten', -250, 19),
		position('Dokumentation', -300, 19, -3, 100),
	],

	// ---- USt-Zeilen (fields.taxBreakdown) -----------------------------------------
	/** `+ USt. 19 % 389,50 EUR` — one printed VAT line without a net base. */
	steuerzeile19: [ustZeile(19, null, 389.5)],
	/** `+ USt. 19 % -389,50 EUR` — the same line printed negative. */
	steuerzeile19negativ: [ustZeile(19, null, -389.5)],
	/** `USt. 19 % auf 1.000,00 = 190,00` and `USt. 7 % auf 50,00 = 3,50`. */
	steuerzeilen19und7: [ustZeile(19, 1000, 190), ustZeile(7, 50, 3.5)],

	// ---- Gedruckte Zeilen (Extract: ein Eintrag je gedruckter Zeile) ---------------
	/** Address block with a country line — the block parser must take it as country, not as street. */
	adresseMitLand: [
		'Rechnungsempfänger:',
		'Beispiel Kunde AG',
		'Beispielweg 5',
		'54321 Beispielstadt',
		'Deutschland',
	],
	/** The same block without the country line — the default country applies. */
	adresseOhneLand: [
		'Rechnungsempfänger:',
		'Beispiel Kunde AG',
		'Beispielweg 5',
		'54321 Beispielstadt',
	],
	/** Three item lines, two of them `Menge x Preis Betrag` → net 2.050,00. */
	positionenMengeMalPreis: [
		'Beratung Juli 2026 10 x 150,00 1.500,00 EUR',
		'Reisekosten 250,00 EUR',
		'Dokumentation 3 x 100,00 300,00 EUR',
	],
	/** The same three lines with the amount only — quantity 1, no unit price. */
	positionenNurBetrag: [
		'Beratung Juli 2026 1.500,00 EUR',
		'Reisekosten 250,00 EUR',
		'Dokumentation 300,00 EUR',
	],
	/** Two lines naming their rate AFTER the amount (INVOICE_TWO_RATES layout) → net 1.050,00. */
	positionenZweiSaetze: ['Beratung Juli 2026 1.000,00 EUR 19 %', 'Fachbuch 50,00 EUR 7 %'],
	/** Two printed VAT lines: 19 % on 1.000,00 and 7 % on 50,00. */
	ustZeilenBeide: ['+ USt. 19 % 190,00 EUR', '+ USt. 7 % 3,50 EUR'],

	// ---- Adressblock (fields.buyerAddress) ----------------------------------------
	adresseBeispielKunde: {
		name: 'Beispiel Kunde AG',
		street: 'Beispielweg 5',
		postalCode: '54321',
		city: 'Beispielstadt',
		countryCode: 'DE',
	},

	// ---- Leistungszeitraum (fields.servicePeriod) ---------------------------------
	zeitraumJuli: { start: '2026-07-01', end: '2026-07-31' },
	zeitraumNurStart: { start: '2026-07-01' },
	zeitraumVerkehrt: { start: '2026-07-31', end: '2026-07-01' },
};

export const MARKEN_NAMEN = Object.keys(MARKEN);
