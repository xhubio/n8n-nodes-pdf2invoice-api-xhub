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
