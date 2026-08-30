import { extractDocuments, missingRequired, splitUnits } from '../shared/extract';
import { getPreset } from '../shared/presets';
import { compileRules, loadRules } from '../shared/rules';
import {
	ATTACHMENT_PAGE,
	CREDIT_NOTE_TEXT,
	INVOICE_TEXT,
	INVOICE_TEXT_VARIANT,
} from './fixtures/texts';

const invoiceRules = compileRules(getPreset('generic-invoice-de'));
const creditRules = compileRules(getPreset('generic-credit-note-de'));

describe('extract — generic invoice preset', () => {
	const [doc] = extractDocuments([INVOICE_TEXT], invoiceRules);

	it('reads header fields, totals and the address block', () => {
		expect(doc.document).toEqual({ index: 1, pageRange: [1, 1], type: 'invoice' });
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'RE-2026-0042',
			issueDate: '2026-07-14',
			dueDate: '2026-08-13',
			orderNumber: 'PO-4711',
			sellerVatId: 'DE123456788',
			subtotal: 2050,
			taxRate: 19,
			taxAmount: 389.5,
			total: 2439.5,
			documentType: 'invoice',
			notes: 'Leistungszeitraum: Juli 2026',
			buyerAddress: {
				name: 'Beispiel Kunde AG',
				street: 'Beispielweg 5',
				postalCode: '54321',
				city: 'Beispielstadt',
				countryCode: 'DE',
			},
		});
		expect(doc.missing).toEqual([]);
	});

	it('reads three line items, with and without quantity × unit price', () => {
		const items = doc.fields.items as Array<Record<string, unknown>>;
		expect(items.map((i) => [i.description, i.quantity, i.unitPrice, i.netAmount])).toEqual([
			['Beratung Juli 2026', 10, 150, 1500],
			['Reisekosten', 1, null, 250],
			['Dokumentation', 3, 100, 300],
		]);
	});

	it('handles the numeric date and a document number split by the text layer', () => {
		const [v] = extractDocuments([INVOICE_TEXT_VARIANT], invoiceRules);
		expect(v.fields.invoiceNumber).toBe('RE-2026-0043');
		expect(v.fields.issueDate).toBe('2026-07-15');
		expect(v.fields.orderNumber).toBeNull();
		expect(v.missing).toEqual(['orderNumber']);
		expect(missingRequired(v, invoiceRules)).toEqual([]);
	});

	it('emits one document per page and skips pages without a document number', () => {
		const docs = extractDocuments(
			[INVOICE_TEXT, ATTACHMENT_PAGE, INVOICE_TEXT_VARIANT],
			invoiceRules,
		);
		expect(
			docs.map((d) => [d.document.index, d.document.pageRange, d.fields.invoiceNumber]),
		).toEqual([
			[1, [1, 1], 'RE-2026-0042'],
			[2, [3, 3], 'RE-2026-0043'],
		]);
	});

	it('lists required fields first in missing[] and never guesses', () => {
		const noDate = INVOICE_TEXT.replace('Rechnungsdatum: 14. Juli 2026\n', '').replace(
			'Bestellnummer: PO-4711\n',
			'',
		);
		const [d] = extractDocuments([noDate], invoiceRules);
		expect(d.fields.issueDate).toBeNull();
		expect(d.missing[0]).toBe('issueDate');
		expect(missingRequired(d, invoiceRules)).toEqual(['issueDate']);
	});
});

describe('extract — generic credit note preset', () => {
	const [doc] = extractDocuments([CREDIT_NOTE_TEXT], creditRules);

	it('reads a credit note with reduced VAT and negative amounts as printed', () => {
		expect(doc.document.type).toBe('credit_note');
		expect(doc.fields).toMatchObject({
			invoiceNumber: 'GS-2026-0007',
			issueDate: '2026-06-17',
			orderNumber: 'V-2026-11',
			subtotal: -1991.11,
			taxRate: 7,
			taxAmount: -139.38,
			total: -2130.49,
			sellerVatId: 'DE123456788',
		});
		expect(doc.fields.notes).toBe(
			'Referenz: V-2026-11\nAbnahmestelle: Beispielweg 5, 54321 Beispielstadt',
		);
	});

	it('falls back to one collection item over the stated net amount', () => {
		const items = doc.fields.items as Array<Record<string, unknown>>;
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			description: 'Credit per attached statement',
			netAmount: -1991.11,
			quantity: 1,
		});
	});
});

describe('extract — separator mode and scopes', () => {
	it('splits one long text at a separator line', () => {
		const rules = loadRules({
			version: 1,
			pageSplit: {
				mode: 'separator',
				pattern: '^Musterfirma GmbH ·',
				skipWithout: 'invoiceNumber',
			},
			fields: {
				invoiceNumber: {
					pattern: '^Rechnungsnummer:\\s*(?<v>\\S.*)$',
					transform: 'id',
					required: true,
				},
			},
		});
		const joined = `${INVOICE_TEXT}\n${INVOICE_TEXT_VARIANT}`;
		expect(splitUnits([joined], rules).map((u) => u.pageRange)).toEqual([
			[1, 1],
			[1, 1],
		]);
		expect(extractDocuments([joined], rules).map((d) => d.fields.invoiceNumber)).toEqual([
			'RE-2026-0042',
			'RE-2026-0043',
		]);
	});

	it('supports text scope, last occurrence and mode none', () => {
		const rules = loadRules({
			version: 1,
			pageSplit: { mode: 'none' },
			fields: {
				lastAmount: {
					pattern: '(?<v>[\\d.]+,\\d{2}) EUR$',
					scope: 'text',
					occurrence: 'last',
					transform: 'number-de',
				},
				firstAmount: {
					pattern: '(?<v>[\\d.]+,\\d{2}) EUR$',
					scope: 'text',
					transform: 'number-de',
				},
			},
		});
		const [d] = extractDocuments([INVOICE_TEXT, ATTACHMENT_PAGE], rules);
		expect(d.document.pageRange).toEqual([1, 2]);
		expect(d.fields.firstAmount).toBe(1500);
		expect(d.fields.lastAmount).toBe(2439.5);
	});
});
