/**
 * The matrix reader against synthetic grids: the geometry guards (each one
 * would otherwise produce a plausible-looking matrix with the wrong cases,
 * silently), the cell and generator syntax, and the base-plus-overrides
 * composition of a case.
 */
import type { Raster } from './runner/zellraster';
import {
	DATEN,
	leseMatrix,
	matrixZuStruktur,
	zerlegeGenerator,
	zerlegeZelle,
} from './runner/matrix';
import type { Fall } from './runner/struktur';

const GEN_ZEILEN = ['documentType=invoice', 'documentType=credit_note'];
const GEN_SPALTEN = [
	'ref::AssembleInvoice::OK_1',
	'ref::AssembleInvoice::OK_1; total=zahl::-2439.5',
];

/** A 2 × 2 matrix in nanook's geometry; `patch` edits cells before it is returned. */
function raster(
	patch: (z: (r: number, c: number, v: string) => void) => void = () => undefined,
): Raster {
	const r: Raster = [];
	const set = (row: number, col: number, v: string) => {
		while (r.length <= row) r.push([]);
		while (r[row].length <= col) r[row].push('');
		r[row][col] = v;
	};
	set(0, 0, '<MATRIX_TABLE>');
	['name', 'shortName', 'position', 'execute', 'generator', 'description'].forEach((m, i) => {
		set(0, i + 1, m);
		set(i + 1, 0, m);
	});
	['positiv', 'negativ'].forEach((name, ci) => {
		const c = DATEN + ci;
		set(1, c, name);
		set(2, c, name.slice(0, 3));
		set(3, c, `c${ci}`);
		set(4, c, 'true');
		set(5, c, GEN_SPALTEN[ci]);
		set(6, c, `${name} gedruckt`);
	});
	['invoice', 'credit_note'].forEach((name, ri) => {
		const row = DATEN + ri;
		set(row, 1, name);
		set(row, 2, name.slice(0, 3));
		set(row, 3, `r${ri}`);
		set(row, 4, 'true');
		set(row, 5, GEN_ZEILEN[ri]);
		set(row, DATEN, `angenommen; typ::${name}; fehler::keine`);
		set(
			row,
			DATEN + 1,
			'angenommen; typ::credit_note; warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS: nein',
		);
	});
	set(0, DATEN + 2, '<END>');
	set(DATEN + 2, 0, '<END>');
	patch(set);
	return r;
}

const OK_1: Fall = {
	name: 'OK_1',
	spalte: 6,
	tags: ['valid'],
	sekundaer: [{ feld: 'verkaeufer', klasse: 'vollstaendig', wert: '' }],
	primaer: [
		{ feld: 'documentType', klasse: 'invoice', wert: 'invoice' },
		{ feld: 'total', klasse: '2.439,50', wert: 'zahl::2439.5' },
	],
	reaktion: 'angenommen',
	wirkungen: ['fehler::keine'],
};
const aufloeser = (ref: { tabelle: string; fall: string }) => {
	if (ref.tabelle === 'AssembleInvoice' && ref.fall === 'OK_1') return structuredClone(OK_1);
	throw new Error(`kein Fall ${ref.tabelle}::${ref.fall}`);
};

describe('matrix — Geometrie', () => {
	it('reads rows, columns, cells and the setup axis of a well-formed sheet', () => {
		const m = leseMatrix(raster(), 'Probe');
		expect(m.zeilen.map((z) => z.name)).toEqual(['invoice', 'credit_note']);
		expect(m.spalten.map((s) => s.name)).toEqual(['positiv', 'negativ']);
		expect(m.aufbau).toBe('spalten');
		expect(m.zellen[1][1]).toEqual({
			art: 'entschieden',
			reaktion: 'angenommen',
			wirkungen: ['typ::credit_note', 'warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS: nein'],
		});
	});

	it('refuses a sheet that is not a matrix, a shifted meta label, and content in the blank line', () => {
		expect(() =>
			leseMatrix(
				raster((s) => s(0, 0, '<DECISION_TABLE>')),
				'P',
			),
		).toThrow(/A1 ist/);
		expect(() =>
			leseMatrix(
				raster((s) => s(0, 2, 'short name')),
				'P',
			),
		).toThrow(/C1 ist „short name"/);
		expect(() =>
			leseMatrix(
				raster((s) => s(3, 0, 'pos')),
				'P',
			),
		).toThrow(/A4 ist „pos"/);
		expect(() =>
			leseMatrix(
				raster((s) => s(DATEN - 1, 1, 'x')),
				'P',
			),
		).toThrow(/Zeile 8 bleibt leer/);
		expect(() =>
			leseMatrix(
				raster((s) => s(2, DATEN - 1, 'x')),
				'P',
			),
		).toThrow(/Spalte H bleibt leer/);
	});

	it('needs <END> twice — nanook skips the sheet silently when one is missing', () => {
		expect(() =>
			leseMatrix(
				raster((s) => s(0, DATEN + 2, '')),
				'P',
			),
		).toThrow(/Zeile 1: fehlt/);
		expect(() =>
			leseMatrix(
				raster((s) => s(DATEN + 2, 0, '')),
				'P',
			),
		).toThrow(/Spalte A: fehlt/);
	});

	it('throws on an empty cell and names every undecided pair', () => {
		expect(() =>
			leseMatrix(
				raster((s) => s(DATEN + 1, DATEN, '')),
				'P',
			),
		).toThrow(/1 von 4 Zellen sind leer[\s\S]*I10 {2}credit_note × positiv/);
	});

	it('requires exactly one axis to carry ref:: in every element', () => {
		expect(() =>
			leseMatrix(
				raster((s) => s(5, DATEN + 1, 'total=zahl::-2439.5')),
				'P',
			),
		).toThrow(/ganz oder gar nicht/);
		expect(() =>
			leseMatrix(
				raster((s) => {
					s(5, DATEN, 'total=zahl::1');
					s(5, DATEN + 1, 'total=zahl::2');
				}),
				'P',
			),
		).toThrow(/KEINE Achse verweist/);
		expect(() =>
			leseMatrix(
				raster((s) => {
					s(DATEN, 5, 'ref::AssembleInvoice::OK_1');
					s(DATEN + 1, 5, 'ref::AssembleInvoice::OK_1');
				}),
				'P',
			),
		).toThrow(/BEIDE Achsen/);
	});

	it('refuses a nameless row, execute other than true, and a duplicate name', () => {
		expect(() =>
			leseMatrix(
				raster((s) => s(DATEN, 1, '')),
				'P',
			),
		).toThrow(/ohne name/);
		expect(() =>
			leseMatrix(
				raster((s) => s(4, DATEN, 'false')),
				'P',
			),
		).toThrow(/execute ist „false"/);
		expect(() =>
			leseMatrix(
				raster((s) => s(DATEN + 1, 1, 'invoice')),
				'P',
			),
		).toThrow(/zweimal/);
	});
});

describe('matrix — Zellen und Generatoren', () => {
	it('parses a decided cell, negations included, and an open one', () => {
		expect(
			zerlegeZelle(' abgelehnt; fehler::PDF2INV_TOTALS_MISMATCH@total; warnung::keine '),
		).toEqual({
			art: 'entschieden',
			reaktion: 'abgelehnt',
			wirkungen: ['fehler::PDF2INV_TOTALS_MISMATCH@total', 'warnung::keine'],
		});
		expect(zerlegeZelle('offen:SOLL offen — Frage')).toEqual({
			art: 'offen',
			grund: 'SOLL offen — Frage',
		});
	});

	it('refuses a cell without or with two reactions, and an effect outside the vocabulary', () => {
		expect(() => zerlegeZelle('typ::invoice')).toThrow(/0 Reaktionen/);
		expect(() => zerlegeZelle('angenommen; abgelehnt')).toThrow(/2 Reaktionen/);
		expect(() => zerlegeZelle('angenommen; ok')).toThrow(/„ok" ist nicht im Vokabular/);
		expect(() => zerlegeZelle('angenommen; feld::invoice.total')).toThrow(/nicht im Vokabular/);
		expect(() => zerlegeZelle('angenommen; typ::a: nein: nein')).toThrow(/nicht im Vokabular/);
	});

	it('parses ref:: plus assignments and refuses everything else', () => {
		expect(zerlegeGenerator('ref::AssembleInvoice::OK_1; total=zahl::-1; items=marke::x')).toEqual({
			text: 'ref::AssembleInvoice::OK_1; total=zahl::-1; items=marke::x',
			ref: { tabelle: 'AssembleInvoice', fall: 'OK_1' },
			zuweisungen: [
				{ feld: 'total', wert: 'zahl::-1' },
				{ feld: 'items', wert: 'marke::x' },
			],
		});
		expect(zerlegeGenerator('documentType=gen::blank').ref).toBeUndefined();
		expect(() => zerlegeGenerator('')).toThrow(/Generator leer/);
		expect(() => zerlegeGenerator('ref::A::1; ref::B::2')).toThrow(/zwei Referenzen/);
		expect(() => zerlegeGenerator('invoice')).toThrow(/weder ref::/);
		expect(() => zerlegeGenerator('total=')).toThrow(/ohne Wert/);
		expect(() => zerlegeGenerator('total=1; total=2')).toThrow(/zweimal/);
		expect(() => zerlegeGenerator('1total=1')).toThrow(/kein Feldname/);
	});
});

describe('matrix — Struktur', () => {
	it('composes every cell from the referenced case, the setup overrides, then the action', () => {
		const s = matrixZuStruktur(leseMatrix(raster(), 'Probe'), aufloeser);
		expect(s.faelle.map((f) => f.name)).toEqual(['r0:c0', 'r0:c1', 'r1:c0', 'r1:c1']);
		const f = s.faelle[3];
		expect(f.beschreibung).toBe('credit_note × negativ — negativ gedruckt');
		expect(f.sekundaer).toEqual(OK_1.sekundaer);
		expect(f.primaer).toEqual([
			{ feld: 'documentType', klasse: 'credit_note', wert: 'credit_note' },
			{ feld: 'total', klasse: 'zahl::-2439.5', wert: 'zahl::-2439.5' },
		]);
		expect(f.reaktion).toBe('angenommen');
		expect(f.wirkungen).toEqual([
			'typ::credit_note',
			'warnung::PDF2INV_DOCUMENT_TYPE_AMBIGUOUS: nein',
		]);
		expect(f.tags).toEqual(['valid']);
		expect(f.spalte).toBe(DATEN + 2);
		expect(s.faelle[0].primaer[0]).toEqual({
			feld: 'documentType',
			klasse: 'invoice',
			wert: 'invoice',
		});
	});

	it('turns an open cell into a luecke case with the reason as its only effect', () => {
		const m = leseMatrix(
			raster((s) => s(DATEN + 1, DATEN + 1, 'offen:SOLL offen')),
			'Probe',
		);
		const f = matrixZuStruktur(m, aufloeser).faelle[3];
		expect(f.tags).toEqual(['luecke']);
		expect(f.wirkungen).toEqual(['offen:SOLL offen']);
	});

	it('routes a Sekundärdaten assignment to the base state and validates the class', () => {
		const m = leseMatrix(
			raster((s) => s(DATEN, 5, 'documentType=invoice; verkaeufer=ohne iban')),
			'P',
		);
		const f = matrixZuStruktur(m, aufloeser).faelle[0];
		expect(f.sekundaer).toEqual([{ feld: 'verkaeufer', klasse: 'ohne iban', wert: 'ohne iban' }]);
		const falsch = leseMatrix(
			raster((s) => s(DATEN, 5, 'documentType=invoice; verkaeufer=x')),
			'P',
		);
		expect(() => matrixZuStruktur(falsch, aufloeser)).toThrow(/Unbekannte Klasse „x"/);
	});

	it('refuses an unknown mark, an unknown reference, and a base that is itself a gap', () => {
		const marke = leseMatrix(
			raster((s) => s(DATEN, 5, 'items=marke::gibtEsNicht')),
			'P',
		);
		expect(() => matrixZuStruktur(marke, aufloeser)).toThrow(
			/r0:c0 .*Unbekannte Marke „gibtEsNicht"/,
		);
		const ref = leseMatrix(
			raster((s) => s(5, DATEN, 'ref::AssembleInvoice::OK_2')),
			'P',
		);
		expect(() => matrixZuStruktur(ref, aufloeser)).toThrow(/kein Fall AssembleInvoice::OK_2/);
		const offen = () => ({
			...structuredClone(OK_1),
			primaer: [{ feld: 'x', klasse: 'offen', wert: 'offen:kein Feld' }],
		});
		expect(() => matrixZuStruktur(leseMatrix(raster(), 'P'), offen)).toThrow(
			/traegt selbst eine Luecke \(x\)/,
		);
	});
});
