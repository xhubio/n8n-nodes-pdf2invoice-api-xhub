/** The effect vocabulary, line by line, against synthetic bodies. */
import type { Antwort } from './runner/laufer';
import { VOKABULAR, pruefeWirkungen, zerlege, zerlegePfad } from './runner/wirkungen';

const assemble: Antwort = {
	accepted: false,
	status: 0,
	body: {
		ok: false,
		documentType: 'credit_note',
		invoice: {
			type: 'credit_note',
			total: 119,
			taxSummary: [{ taxRate: 19, netAmount: 100, taxAmount: 19 }],
			servicePeriod: { start: '2026-07-01', end: '2026-07-31' },
			countrySpecific: { countryCode: 'DE', buyerReference: '991-12345-67' },
		},
		checks: [
			{ code: 'PDF2INV_TOTALS_MISMATCH', severity: 'error', message: 'm', field: 'subtotal' },
			{ code: 'PDF2INV_TAX_MISMATCH', severity: 'error', message: 'm', field: 'taxSummary[0]' },
			{ code: 'PDF2INV_REFERENCE_MISSING', severity: 'warning', message: 'm' },
		],
	},
};

const extract: Antwort = {
	accepted: false,
	status: 0,
	body: {
		documentsFound: 1,
		document: { index: 1, pageRange: [1, 1], type: 'invoice' },
		fields: { invoiceNumber: 'RE-1', orderNumber: null, items: [{ netAmount: 1 }] },
		missing: ['orderNumber', 'issueDate'],
		missingRequired: ['issueDate'],
		warnings: [],
	},
};

const pruefe = (erwartet: string[], antwort = assemble, pageObject = 'assemble') =>
	pruefeWirkungen({ pageObject, erwartet, antwort });

describe('wirkungen — Zerlegung', () => {
	it('splits the negation only at the end and forbids it in values', () => {
		expect(zerlege('typ::invoice')).toEqual({ wirkung: 'typ::invoice', soll: true });
		expect(zerlege('typ::invoice: nein')).toEqual({ wirkung: 'typ::invoice', soll: false });
		expect(zerlege('feld::a="x: nein": nein').fehler).toMatch(/in Werten verboten/);
		expect(zerlege('feld::a="x: nein"').fehler).toMatch(/in Werten verboten/);
	});

	it('reads paths with dots, indexes and length', () => {
		expect(zerlegePfad('invoice.taxSummary[0].taxRate')).toEqual([
			'invoice',
			'taxSummary',
			0,
			'taxRate',
		]);
		expect(zerlegePfad('checks.length')).toEqual(['checks', 'length']);
		expect(zerlegePfad('a[1][2].b')).toEqual(['a', 1, 2, 'b']);
		expect(zerlegePfad('a[x]')).toBeUndefined();
	});
});

describe('wirkungen — assemble', () => {
	it('typ:: reads the resolved document type', () => {
		expect(pruefe(['typ::credit_note'])).toEqual([]);
		expect(pruefe(['typ::invoice'])[0]).toMatch(
			/„typ::invoice" trat NICHT ein \(Typ ist credit_note\)/,
		);
		expect(pruefe(['typ::credit_note: nein'])[0]).toMatch(/trat ein, obwohl sie es nicht sollte/);
		expect(pruefe(['typ::invoice: nein'])).toEqual([]);
	});

	it('fehler:: and warnung:: with and without @field', () => {
		expect(pruefe(['fehler::PDF2INV_TOTALS_MISMATCH'])).toEqual([]);
		expect(pruefe(['fehler::PDF2INV_TOTALS_MISMATCH@subtotal'])).toEqual([]);
		expect(pruefe(['fehler::PDF2INV_TOTALS_MISMATCH@total'])[0]).toMatch(
			/trat NICHT ein \(gemeldet: PDF2INV_TOTALS_MISMATCH@subtotal, PDF2INV_TAX_MISMATCH@taxSummary\[0\]\)/,
		);
		expect(pruefe(['fehler::PDF2INV_REFERENCE_MISSING'])).toHaveLength(1); // it is a warning, not an error
		expect(pruefe(['warnung::PDF2INV_REFERENCE_MISSING'])).toEqual([]);
		expect(pruefe(['fehler::PDF2INV_TAX_MISMATCH: nein'])[0]).toMatch(/obwohl sie es nicht sollte/);
	});

	it('fehler::keine / warnung::keine and the closed world over the named codes', () => {
		expect(pruefe(['fehler::keine'])).toHaveLength(1);
		expect(pruefe(['warnung::keine'])).toHaveLength(1);
		expect(pruefe(['fehler::PDF2INV_TOTALS_MISMATCH', 'keine weiteren fehler'])[0]).toMatch(
			/„keine weiteren fehler" trat NICHT ein \(nicht genannt: PDF2INV_TAX_MISMATCH@taxSummary\[0\]\)/,
		);
		expect(
			pruefe([
				'fehler::PDF2INV_TOTALS_MISMATCH@subtotal',
				'fehler::PDF2INV_TAX_MISMATCH',
				'keine weiteren fehler',
			]),
		).toEqual([]);
		// a negated code does not open the world
		expect(pruefe(['fehler::PDF2INV_TAX_MISMATCH: nein', 'keine weiteren fehler'])).toHaveLength(2);
		expect(pruefe(['warnung::PDF2INV_REFERENCE_MISSING', 'keine weiteren warnungen'])).toEqual([]);
		expect(pruefe(['keine weiteren warnungen'])[0]).toMatch(
			/nicht genannt: PDF2INV_REFERENCE_MISSING/,
		);
	});

	it('feld:: compares a JSON literal or `fehlt` at a path under invoice/checks', () => {
		expect(pruefe(['feld::invoice.total=119'])).toEqual([]);
		expect(pruefe(['feld::invoice.taxSummary[0].taxRate=19'])).toEqual([]);
		expect(pruefe(['feld::invoice.taxSummary.length=1'])).toEqual([]);
		expect(pruefe(['feld::checks.length=3'])).toEqual([]);
		expect(
			pruefe(['feld::invoice.servicePeriod={"end":"2026-07-31","start":"2026-07-01"}']),
		).toEqual([]);
		expect(pruefe(['feld::invoice.countrySpecific.buyerReference="991-12345-67"'])).toEqual([]);
		expect(pruefe(['feld::invoice.amountDue=fehlt'])).toEqual([]);
		expect(pruefe(['feld::invoice.total=fehlt'])[0]).toMatch(/trat NICHT ein \(ist 119\)/);
		expect(pruefe(['feld::invoice.total=120'])[0]).toMatch(/trat NICHT ein \(ist 119\)/);
		expect(pruefe(['feld::invoice.total=119: nein'])[0]).toMatch(/obwohl sie es nicht sollte/);
		expect(pruefe(['feld::invoice.nix.tief=1'])[0]).toMatch(/Pfad endet bei „nix"/);
	});

	it('refuses wrong roots, unreadable literals and unknown effects — never silently', () => {
		expect(pruefe(['feld::fields.total=1'])[0]).toMatch(
			/nicht messbar: Wurzel „fields" — bei assemble erlaubt: invoice, checks/,
		);
		expect(pruefe(['feld::invoice.total=1,5'])[0]).toMatch(/kein JSON-Literal/);
		expect(pruefe(['feld::invoice.total'])[0]).toMatch(/braucht die Form/);
		expect(pruefe(['fehlt::orderNumber'])[0]).toMatch(/nur bei extract/);
		expect(pruefe(['ok'])[0]).toMatch(/kennt der Laeufer nicht — Vokabular/);
		expect(pruefe(['ok'])[0]).toContain(VOKABULAR);
		// not measurable stays a violation even when negated
		expect(pruefe(['typ::invoice: nein'], { accepted: false, status: 500 })[0]).toMatch(
			/nicht messbar/,
		);
		expect(pruefe(['fehler::keine: nein'], { accepted: false, status: 500 })[0]).toMatch(
			/nicht messbar/,
		);
	});
});

describe('wirkungen — extract', () => {
	it('typ::, fehlt::, pflicht fehlt::, fehlt::keine and feld:: under document/fields/missingRequired', () => {
		expect(pruefe(['typ::invoice'], extract, 'extract')).toEqual([]);
		expect(
			pruefe(
				['fehlt::orderNumber', 'fehlt::issueDate', 'pflicht fehlt::issueDate'],
				extract,
				'extract',
			),
		).toEqual([]);
		expect(pruefe(['pflicht fehlt::orderNumber'], extract, 'extract')[0]).toMatch(
			/trat NICHT ein \(fehlt: issueDate\)/,
		);
		expect(pruefe(['fehlt::keine'], extract, 'extract')[0]).toMatch(
			/fehlt: orderNumber, issueDate/,
		);
		expect(pruefe(['fehlt::orderNumber: nein'], extract, 'extract')[0]).toMatch(/obwohl/);
		expect(
			pruefe(
				['feld::fields.invoiceNumber="RE-1"', 'feld::fields.orderNumber=fehlt'],
				extract,
				'extract',
			),
		).toEqual([]);
		expect(pruefe(['feld::fields.orderNumber=null'], extract, 'extract')).toEqual([]);
		expect(
			pruefe(['feld::fields.items.length=1', 'feld::document.pageRange=[1,1]'], extract, 'extract'),
		).toEqual([]);
		expect(
			pruefe(
				['feld::missingRequired.length=1', 'feld::missingRequired[0]="issueDate"'],
				extract,
				'extract',
			),
		).toEqual([]);
		expect(pruefe(['feld::invoice.total=1'], extract, 'extract')[0]).toMatch(/Wurzel „invoice"/);
		expect(pruefe(['fehler::keine'], extract, 'extract')[0]).toMatch(/nur bei assemble/);
	});
});
