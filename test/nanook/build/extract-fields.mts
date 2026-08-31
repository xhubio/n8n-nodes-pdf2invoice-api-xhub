/**
 * Blatt ExtractFields — one FieldSubSection per PRINTED LINE of the document,
 * in document order; the adapter joins the chosen cells with `\n` into the
 * one page `extractDocuments` reads. Cell = the literal line, `gen::blank` =
 * the line is absent, `marke::<name>` = a multi-line block (runner/marken.ts).
 *
 * Sekundärdatum `regelwerk` = the bundled preset; the label line and the
 * preset belong together (a Gutschrift is read by generic-credit-note-de).
 *
 * CASCADE: one happy path with every preferred class, then one column per
 * non-preferred class — where a class cannot stand alone (a two-rate document
 * needs its own lines, VAT lines and totals; a credit note its own date label
 * and VAT layout) the column changes what it must and says so. The numbers
 * add up in every column: 2.050,00 + 389,50 = 2.439,50 · 2.050,00 + 143,50 =
 * 2.193,50 · 1.050,00 + 190,00 + 3,50 = 1.243,50.
 */
import { type Spalte, type Tabelle, k, wirkungenVon } from './modell.mjs';

const BASIS: Record<string, string> = {
	regelwerk: 'generic-invoice-de',
	kopfzeile: 'Musterfirma',
	adresse: 'mit Land',
	belegLabel: 'Rechnungsnummer',
	datum: 'Monat ausgeschrieben',
	bezugszeile: 'fehlt',
	bestellnummer: 'vorhanden',
	leistungszeitraum: 'Monat',
	positionen: 'Menge x Preis',
	nettozeile: '2.050,00',
	ustZeilen: '19 %',
	gesamtzeile: '2.439,50',
	faelligkeit: 'vorhanden',
	ustIdNr: 'vorhanden',
};

const ZEITRAUM_JULI = 'feld::fields.servicePeriod={"start":"2026-07-01","end":"2026-07-31"}';
const DREI_POSITIONEN = 'feld::fields.items.length=3';
const BRUTTO = 'feld::fields.total=2439.5';

const fall = (
	name: string,
	beschreibung: string,
	aenderung: Record<string, string>,
	reaktion: Spalte['reaktion'],
	wirkungen: Spalte['wirkungen'],
): Spalte => ({
	name,
	beschreibung,
	wahl: { ...BASIS, ...aenderung },
	reaktion,
	wirkungen,
	tags: [reaktion === 'angenommen' ? 'valid' : 'negative'],
});

const SPALTEN: Spalte[] = [
	fall('OK_1', 'Rechnung, jede Zeile in der bevorzugten Form — alles gelesen', {}, 'angenommen', [
		'typ::invoice',
		'fehlt::keine',
		'feld::document.type="invoice"',
		'feld::fields.invoiceNumber="RE-2026-0042"',
		'feld::fields.issueDate="2026-07-14"',
		'feld::fields.orderNumber="PO-4711"',
		ZEITRAUM_JULI,
		'feld::fields.buyerAddress.name="Beispiel Kunde AG"',
		'feld::fields.buyerAddress.countryCode="DE"',
		DREI_POSITIONEN,
		'feld::fields.items[0].quantity=10',
		'feld::fields.items[0].unitPrice=150',
		'feld::fields.subtotal=2050',
		'feld::fields.taxRate=19',
		'feld::fields.taxAmount=389.5',
		'feld::fields.taxBreakdown.length=1',
		BRUTTO,
		'feld::fields.dueDate="2026-08-13"',
		'feld::fields.sellerVatId="DE123456788"',
	]),
	fall(
		'adresse_ohne_land',
		'Adressblock ohne Landzeile — das Vorgabeland gilt, die Stadt bleibt Stadt',
		{ adresse: 'ohne Land' },
		'angenommen',
		[
			'fehlt::keine',
			'feld::fields.buyerAddress.city="Beispielstadt"',
			'feld::fields.buyerAddress.countryCode="DE"',
		],
	),
	fall(
		'adresse_fehlt',
		'kein Adressblock — buyerAddress fehlt, ist aber keine Pflicht',
		{ adresse: 'fehlt' },
		'angenommen',
		['fehlt::buyerAddress', 'feld::fields.buyerAddress=null', 'feld::document.type="invoice"'],
	),
	fall(
		'gutschrift',
		'Gutschrift mit ihrem Regelwerk: Gutschrift Nr., Gutschriftsdatum, „Zzgl. MwSt." — Bestellnummer liest es nicht (Referenz:)',
		{
			regelwerk: 'generic-credit-note-de',
			belegLabel: 'Gutschrift',
			datum: 'Gutschriftsdatum',
			ustZeilen: 'Gutschrift-Layout',
		},
		'angenommen',
		[
			'typ::credit_note',
			'feld::fields.invoiceNumber="GS-2026-0007"',
			'feld::fields.issueDate="2026-07-14"',
			'feld::fields.subtotal=2050',
			'feld::fields.taxAmount=389.5',
			BRUTTO,
			DREI_POSITIONEN,
			'fehlt::orderNumber',
			'fehlt::referencedInvoiceNumber',
		],
	),
	fall(
		'teilrechnung',
		'Teilrechnung mit ihrem Regelwerk: „Nettobetrag" ist dort die Bemessungsgrundlage, subtotal fehlt',
		{ regelwerk: 'generic-partial-invoice-de', belegLabel: 'Teilrechnung' },
		'angenommen',
		[
			'typ::partial',
			'feld::fields.invoiceNumber="TR-2026-0001"',
			'feld::fields.taxableAmount=2050',
			'fehlt::subtotal',
			BRUTTO,
			DREI_POSITIONEN,
			ZEITRAUM_JULI,
		],
	),
	fall(
		'rechnungskorrektur',
		'Rechnungskorrektur mit ihrem Regelwerk und der Bezugszeile — Nummer und Datum der Rechnung',
		{
			regelwerk: 'generic-correction-de',
			belegLabel: 'Rechnungskorrektur',
			bezugszeile: 'zu Rechnung',
		},
		'angenommen',
		[
			'typ::correction',
			'fehlt::keine',
			'feld::fields.invoiceNumber="RK-2026-0002"',
			'feld::fields.referencedInvoiceNumber="RE-2026-0042"',
			'feld::fields.referencedInvoiceDate="2026-07-14"',
			BRUTTO,
			DREI_POSITIONEN,
		],
	),
	fall(
		'stornorechnung',
		'Stornorechnung: das Korrektur-Regelwerk liest sie als Gutschrift (381); das Vorzeichen ist Sache der Matrix Belegart',
		{
			regelwerk: 'generic-correction-de',
			belegLabel: 'Stornorechnung',
			bezugszeile: 'zu Rechnung',
		},
		'angenommen',
		[
			'typ::credit_note',
			'fehlt::keine',
			'feld::fields.invoiceNumber="ST-2026-0005"',
			'feld::fields.referencedInvoiceNumber="RE-2026-0042"',
		],
	),
	fall(
		'label_fehlt',
		'keine Belegnummer-Zeile — die Seite gilt als Anlage (skipWithout), kein Dokument',
		{ belegLabel: 'fehlt' },
		'abgelehnt',
		['feld::document=null', 'feld::fields.invoiceNumber=fehlt'],
	),
	fall('datum_numerisch', 'Rechnungsdatum 14.07.2026', { datum: 'numerisch' }, 'angenommen', [
		'fehlt::keine',
		'feld::fields.issueDate="2026-07-14"',
	]),
	fall('datum_iso', 'Rechnungsdatum 2026-07-14', { datum: 'ISO' }, 'angenommen', [
		'fehlt::keine',
		'feld::fields.issueDate="2026-07-14"',
	]),
	fall(
		'datum_fehlt',
		'keine Datumszeile — Pflichtfeld, das Dokument ist nicht verwendbar; nie „heute"',
		{ datum: 'fehlt' },
		'abgelehnt',
		['pflicht fehlt::issueDate', 'feld::fields.issueDate=null', 'feld::document.type="invoice"'],
	),
	fall(
		'bestellnummer_fehlt',
		'keine Bestellnummer — fehlt, keine Pflicht',
		{ bestellnummer: 'fehlt' },
		'angenommen',
		['fehlt::orderNumber', 'feld::fields.orderNumber=null'],
	),
	fall(
		'zeitraum_paar',
		'Leistungszeitraum als Datumspaar',
		{ leistungszeitraum: 'Paar' },
		'angenommen',
		['fehlt::keine', ZEITRAUM_JULI],
	),
	fall(
		'zeitraum_haengend',
		'Leistungszeitraum mit haengendem Trenner (pdf.js brach die Zeile) — das Ende wird nie geraten',
		{ leistungszeitraum: 'haengender Trenner' },
		'angenommen',
		['fehlt::servicePeriod', 'feld::fields.servicePeriod=null'],
	),
	fall('zeitraum_fehlt', 'kein Leistungszeitraum', { leistungszeitraum: 'fehlt' }, 'angenommen', [
		'fehlt::servicePeriod',
		'feld::fields.servicePeriod=null',
	]),
	fall(
		'positionen_nur_betrag',
		'Positionen nur mit Betrag — Menge 1, kein Einzelpreis',
		{ positionen: 'nur Betrag' },
		'angenommen',
		[
			'fehlt::keine',
			DREI_POSITIONEN,
			'feld::fields.items[0].quantity=1',
			'feld::fields.items[0].unitPrice=null',
			'feld::fields.items[0].netAmount=1500',
		],
	),
	fall(
		'positionen_keine',
		'keine Positionszeile — items leer (Warnung im Dokument), die Summen bleiben lesbar',
		{ positionen: 'keine' },
		'angenommen',
		['fehlt::keine', 'feld::fields.items.length=0', 'feld::fields.subtotal=2050'],
	),
	fall(
		'ust_7',
		'USt 7 % auf 2.050,00 = 143,50 — Brutto 2.193,50',
		{ ustZeilen: '7 %', gesamtzeile: '2.193,50' },
		'angenommen',
		[
			'fehlt::keine',
			'feld::fields.taxRate=7',
			'feld::fields.taxAmount=143.5',
			'feld::fields.taxBreakdown[0].taxRate=7',
			'feld::fields.total=2193.5',
		],
	),
	fall(
		'ust_beide',
		'zwei Saetze, Satz am Zeilenende — die generische items.line liest die Zeilen nicht (kein taxRate-Group): Nettobasis je Satz fehlt, benannt',
		{
			positionen: 'zwei Saetze am Zeilenende',
			nettozeile: '1.050,00',
			ustZeilen: 'beide',
			gesamtzeile: '1.243,50',
		},
		'angenommen',
		[
			'feld::fields.taxBreakdown.length=2',
			'feld::fields.items.length=0',
			'fehlt::taxBreakdown[0].netAmount',
			'fehlt::taxBreakdown[1].netAmount',
			'feld::fields.taxRate=19',
			'feld::fields.taxAmount=190',
			'feld::fields.subtotal=1050',
			'feld::fields.total=1243.5',
		],
	),
	fall(
		'ust_keine',
		'keine USt-Zeile — Satz und Steuer fehlen, keine Pflicht',
		{ ustZeilen: 'keine' },
		'angenommen',
		['fehlt::taxRate', 'fehlt::taxAmount', 'feld::fields.taxBreakdown.length=0'],
	),
	fall(
		'gesamt_fehlt',
		'keine Gesamtbetrag-Zeile — Pflichtfeld',
		{ gesamtzeile: 'fehlt' },
		'abgelehnt',
		['pflicht fehlt::total', 'feld::fields.total=null'],
	),
];

export const EXTRACT_FIELDS: Tabelle = {
	blatt: 'ExtractFields',
	sektionen: [
		{
			name: 'Sekundärdaten — das Regelwerk',
			rolle: 'sekundaer',
			felder: [
				{
					name: 'regelwerk',
					kommentar: 'PRESET_NAMES (shared/presets) — der Builder prueft den Namen',
					klassen: [
						k('generic-invoice-de', '', 'Rechnung: Label/Wert-Layout, eine Position je Zeile'),
						k('generic-correction-de', '', 'Rechnungskorrektur (384) / Storno (381) mit Bezug'),
						k('generic-partial-invoice-de', '', 'Abschlags-/Teilrechnung (326)'),
						k('generic-credit-note-de', '', 'Gutschrift (381), „Zzgl. MwSt."'),
					],
				},
			],
		},
		{
			name: 'Primärdaten — die gedruckten Zeilen, in Belegreihenfolge',
			rolle: 'primaer',
			felder: [
				{
					name: 'kopfzeile',
					kommentar: 'Absenderzeile — liest keine Regel',
					klassen: [k('Musterfirma', 'Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt')],
				},
				{
					name: 'adresse',
					kommentar: 'Block „Rechnungsempfänger:" bis zur naechsten Label-Zeile (address-de)',
					klassen: [
						k('mit Land', 'marke::adresseMitLand', 'Beispiel Kunde AG … Deutschland'),
						k('ohne Land', 'marke::adresseOhneLand', 'ohne Landzeile → Vorgabeland DE'),
						k('fehlt', 'gen::blank', 'kein Block'),
					],
				},
				{
					name: 'belegLabel',
					kommentar: 'Belegart und Nummer in einer Zeile — bestimmt das Regelwerk',
					klassen: [
						k('Rechnungsnummer', 'Rechnungsnummer: RE-2026-0042', 'generic-invoice-de → invoice'),
						k('Gutschrift', 'Gutschrift Nr.: GS-2026-0007', 'generic-credit-note-de → credit_note'),
						k(
							'Teilrechnung',
							'Teilrechnung Nr.: TR-2026-0001',
							'generic-partial-invoice-de → partial',
						),
						k(
							'Rechnungskorrektur',
							'Rechnungskorrektur Nr.: RK-2026-0002',
							'generic-correction-de → correction',
						),
						k(
							'Stornorechnung',
							'Stornorechnung Nr.: ST-2026-0005',
							'generic-correction-de → credit_note',
						),
						k('fehlt', 'gen::blank', 'keine Nummer → keine Einheit (skipWithout)'),
					],
				},
				{
					name: 'datum',
					kommentar: 'Belegdatum (date-de)',
					klassen: [
						k('Monat ausgeschrieben', 'Rechnungsdatum: 14. Juli 2026', ''),
						k('numerisch', 'Rechnungsdatum: 14.07.2026', ''),
						k('ISO', 'Rechnungsdatum: 2026-07-14', ''),
						k('Gutschriftsdatum', 'Gutschriftsdatum: 14.07.2026', 'das Label der Gutschrift'),
						k('fehlt', 'gen::blank', 'Pflichtfeld in jedem Regelwerk'),
					],
				},
				{
					name: 'bezugszeile',
					kommentar: 'Bezug auf die Rechnung — Pflicht im Korrektur-Regelwerk',
					klassen: [
						k('fehlt', 'gen::blank', ''),
						k('zu Rechnung', 'zu Rechnung Nr. RE-2026-0042 vom 14.07.2026', 'Nummer und Datum'),
					],
				},
				{
					name: 'bestellnummer',
					kommentar: 'orderNumber (id)',
					klassen: [k('vorhanden', 'Bestellnummer: PO-4711', ''), k('fehlt', 'gen::blank', '')],
				},
				{
					name: 'leistungszeitraum',
					kommentar: 'servicePeriod (period-de)',
					klassen: [
						k('Monat', 'Leistungszeitraum: Juli 2026', '→ 2026-07-01 – 2026-07-31'),
						k('Paar', 'Leistungszeitraum: 01.07.2026 - 31.07.2026', ''),
						k(
							'haengender Trenner',
							'Leistungszeitraum: 01.07.2026 –',
							'Ende fehlt → null, nie geraten',
						),
						k('fehlt', 'gen::blank', ''),
					],
				},
				{
					name: 'positionen',
					kommentar: 'items.line — eine Position je Zeile',
					klassen: [
						k('Menge x Preis', 'marke::positionenMengeMalPreis', '3 Zeilen, netto 2.050,00'),
						k('nur Betrag', 'marke::positionenNurBetrag', 'dieselben 3 Zeilen ohne Menge'),
						k(
							'zwei Saetze am Zeilenende',
							'marke::positionenZweiSaetze',
							'1.000,00 EUR 19 % · 50,00 EUR 7 %',
						),
						k('keine', 'gen::blank', 'keine Positionszeile'),
					],
				},
				{
					name: 'nettozeile',
					kommentar: 'subtotal (Teilrechnung: taxableAmount)',
					klassen: [
						k('2.050,00', 'Nettobetrag 2.050,00 EUR', ''),
						k('1.050,00', 'Nettobetrag 1.050,00 EUR', 'Summe der Zwei-Satz-Positionen'),
					],
				},
				{
					name: 'ustZeilen',
					kommentar: 'taxRate / taxAmount / taxBreakdown',
					klassen: [
						k('19 %', '+ USt. 19 % 389,50 EUR', ''),
						k('7 %', '+ USt. 7 % 143,50 EUR', '7 % auf 2.050,00'),
						k('beide', 'marke::ustZeilenBeide', '19 % 190,00 · 7 % 3,50'),
						k('Gutschrift-Layout', 'Zzgl. MwSt. 19 % 389,50 EUR', 'wie auf einer Gutschrift'),
						k('keine', 'gen::blank', ''),
					],
				},
				{
					name: 'gesamtzeile',
					kommentar: 'total — Pflichtfeld',
					klassen: [
						k('2.439,50', 'Gesamtbetrag 2.439,50 EUR', '2.050,00 + 389,50'),
						k('2.193,50', 'Gesamtbetrag 2.193,50 EUR', '2.050,00 + 143,50'),
						k('1.243,50', 'Gesamtbetrag 1.243,50 EUR', '1.050,00 + 193,50'),
						k('fehlt', 'gen::blank', ''),
					],
				},
				{
					name: 'faelligkeit',
					kommentar: 'dueDate',
					klassen: [k('vorhanden', 'Fällig bis zum 13.08.2026 ohne Abzug.', '')],
				},
				{
					name: 'ustIdNr',
					kommentar: 'sellerVatId (vat-id)',
					klassen: [k('vorhanden', 'USt-IdNr.: DE123456788', '')],
				},
			],
		},
	],
	reaktionen: [
		{ name: 'angenommen', bedeutung: 'ein Dokument, keine Pflichtfelder offen' },
		{ name: 'abgelehnt', bedeutung: 'kein Dokument oder Pflichtfeld offen' },
	],
	wirkungen: wirkungenVon(SPALTEN),
	tags: ['valid', 'negative', 'defekt', 'luecke'],
	spalten: SPALTEN,
};
