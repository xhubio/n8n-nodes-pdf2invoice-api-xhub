/**
 * Synthetic document texts — anonymised layouts, no customer data.
 * Shaped like the text pdf.js returns for Word/Excel invoices: one line per
 * printed line, labels and values on the same line, amounts "1.500,00 EUR".
 */

export const INVOICE_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Deutschland
Rechnungsnummer: RE-2026-0042
Rechnungsdatum: 14. Juli 2026
Bestellnummer: PO-4711
Leistungszeitraum: Juli 2026
Sehr geehrte Damen und Herren,
wir berechnen Ihnen wie vereinbart:
Beratung Juli 2026 10 x 150,00 1.500,00 EUR
Reisekosten 250,00 EUR
Dokumentation 3 x 100,00 300,00 EUR
Nettobetrag 2.050,00 EUR
+ USt. 19 % 389,50 EUR
Gesamtbetrag 2.439,50 EUR
Fällig bis zum 13.08.2026 ohne Abzug.
USt-IdNr.: DE123456788`;

/** Same layout, numeric date, document number split by the text layer, no order number. */
export const INVOICE_TEXT_VARIANT = INVOICE_TEXT.replace('RE-2026-0042', 'RE- 2026 -0043')
	.replace('14. Juli 2026', '15.07.2026')
	.replace('Bestellnummer: PO-4711\n', '');

/** An attachment page without a document number — must be skipped. */
export const ATTACHMENT_PAGE = `Anlage 1 zur Rechnung
Stundennachweis Juli 2026
01.07.2026 Workshop 4,0 h
02.07.2026 Konzept 6,0 h`;

export const CREDIT_NOTE_TEXT = `Energie Muster GmbH · Musterallee 9 · 12345 Musterstadt
Empfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Gutschrift Nr.: GS-2026-0007
Gutschriftsdatum: 17.06.2026
Referenz: V-2026-11
Abnahmestelle: Beispielweg 5, 54321 Beispielstadt
Sehr geehrte Damen und Herren,
aus der Abrechnung ergibt sich folgende Gutschrift:
Restbetrag, netto -1.991,11 EUR
Zzgl. MwSt. 7 % -139,38 EUR
Gutschriftbetrag, brutto -2.130,49 EUR
USt-IdNr.: DE123456788`;

export const SELLER = {
	name: 'Musterfirma GmbH',
	street: 'Musterstraße 1',
	postalCode: '12345',
	city: 'Musterstadt',
	countryCode: 'DE',
	vatId: 'DE123456788',
	email: 'invoices@example.com',
	contact: { name: 'Erika Muster', phone: '+49 30 1234567', email: 'erika.muster@example.com' },
	bankAccount: {
		iban: 'DE02 1203 0000 0000 2020 51',
		bic: 'BYLADEM1001',
		bankName: 'Deutsche Kreditbank',
	},
};

export const CUSTOMERS = {
	'beispiel kunde ag': {
		name: 'Beispiel Kunde AG',
		email: 'accounts-payable@example.org',
		leitwegId: '991-12345-67',
	},
};

/** Invoice with two VAT rates; the amount lines carry the rate after the EUR amount. */
export const INVOICE_TWO_RATES_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Rechnungsnummer: RE-2026-0050
Rechnungsdatum: 16.07.2026
Sehr geehrte Damen und Herren,
Beratung Juli 2026 1.000,00 EUR 19 %
Fachbuch 50,00 EUR 7 %
Nettobetrag 1.050,00 EUR
+ USt. 19 % 190,00 EUR
+ USt. 7 % 3,50 EUR
Gesamtbetrag 1.243,50 EUR
Fällig bis zum 15.08.2026 ohne Abzug.
USt-IdNr.: DE123456788`;

/** Partial invoice on the cumulative performance: prepaid instalments are deducted from the gross total. */
export const PARTIAL_INVOICE_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Abschlagsrechnung Nr.: AR-2026-0003
Rechnungsdatum: 31.07.2026
Auftragsnummer: A-2026-17
Vertragsnummer: V-2026-11
Leistungsstand bis: 31.07.2026
Sehr geehrte Damen und Herren,
wir berechnen den Leistungsstand wie folgt:
Rohbau Bauabschnitt 1 30.000,00 EUR
Rohbau Bauabschnitt 2 20.000,00 EUR
Leistungsstand netto 50.000,00 EUR
+ USt. 19 % 9.500,00 EUR
Leistungsstand brutto 59.500,00 EUR
abzüglich bereits gezahlter Abschläge 23.800,00 EUR
Restbetrag 35.700,00 EUR
Zahlbar bis 14.08.2026 ohne Abzug.
USt-IdNr.: DE123456788`;

/** A share of the order sum: the uninvoiced share is a document-level allowance, "Nettobetrag" is the taxable base. */
export const SHARE_INVOICE_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Teilrechnung Nr.: TR-2026-0001
Rechnungsdatum: 15.07.2026
Auftragsnummer: A-2026-17
Leistungszeitraum: 01.07.2026 - 15.07.2026
Sehr geehrte Damen und Herren,
wir berechnen 35 % der Auftragssumme:
Umbau Verwaltungsgebäude laut Angebot 10.000,00 EUR
abzüglich nicht abgerufener Anteil 65 % 6.500,00 EUR
Nettobetrag 3.500,00 EUR
+ USt. 19 % 665,00 EUR
Gesamtbetrag 4.165,00 EUR
Zahlbar bis 29.07.2026 ohne Abzug.
USt-IdNr.: DE123456788`;

/** Corrected invoice (384): positive amounts, replaces the referenced invoice. */
export const CORRECTION_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Rechnungskorrektur Nr.: RK-2026-0002
Datum: 20.07.2026
zu Rechnung Nr. RE-2026-0042 vom 14.07.2026
Korrekturgrund: Falsche Menge in Position 1
Sehr geehrte Damen und Herren,
wir berichtigen unsere Rechnung wie folgt:
Beratung Juli 2026 8 x 150,00 1.200,00 EUR
Reisekosten 250,00 EUR
Nettobetrag 1.450,00 EUR
+ USt. 19 % 275,50 EUR
Gesamtbetrag 1.725,50 EUR
Zahlbar bis 19.08.2026 ohne Abzug.
USt-IdNr.: DE123456788`;

/** Storno with negative amounts: read by the correction preset as a credit note (381). */
export const STORNO_TEXT = `Musterfirma GmbH · Musterstraße 1 · 12345 Musterstadt
Rechnungsempfänger:
Beispiel Kunde AG
Beispielweg 5
54321 Beispielstadt
Stornorechnung Nr.: ST-2026-0005
Datum: 21.07.2026
storniert Rechnung Nr. RE-2026-0042 vom 14.07.2026
Stornogrund: Doppelt berechnet
Beratung Juli 2026 -10 x 150,00 -1.500,00 EUR
Reisekosten -250,00 EUR
Dokumentation -3 x 100,00 -300,00 EUR
Nettobetrag -2.050,00 EUR
+ USt. 19 % -389,50 EUR
Stornobetrag -2.439,50 EUR
USt-IdNr.: DE123456788`;

/** The credit note with a reference to the invoice it settles (BT-25/26). */
export const CREDIT_NOTE_WITH_REFERENCE_TEXT = CREDIT_NOTE_TEXT.replace(
	'Gutschriftsdatum: 17.06.2026\n',
	'Gutschriftsdatum: 17.06.2026\nzu Rechnung Nr. RE-2026-0031 vom 02.06.2026\n',
);
