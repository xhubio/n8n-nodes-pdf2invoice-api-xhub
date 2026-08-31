/**
 * The matrix sheet writer and its print form. The geometry lives in ONE place
 * — `runner/matrix.ts` (constants, reader, guards) — and the writer proves its
 * own output by running that reader over the grid it produced: a sheet the
 * reader would refuse never reaches the workbook.
 */
import { DATEN, ENDE, MATRIX_MARKE, META, type Matrix, leseMatrix } from '../runner/matrix.js';
import type { Ausgabe, Matrix as MatrixDef, Zeile, Zelle } from './modell.mjs';

const META_BREITEN = [16, 20, 8, 9, 9, 70, 48];
const BLANK_BREITE = 3;
const ZELLEN_BREITE = 70;

function zellText(v: Zelle): string {
	if (v === undefined) return '';
	if (typeof v === 'object') return `=${v.formula}`;
	return String(v);
}

/** Model → rows in nanook's ParserMatrix geometry. */
export function matrixZeilen(def: MatrixDef): Zeile[] {
	const nS = def.spalten.length;
	const breite = DATEN + nS + 1;
	const leer = (): Zelle[] => Array<Zelle>(breite).fill(undefined);
	const zeilen: Zeile[] = [];

	// row 0: marker, the six meta labels of the ROWS, blank, (grid columns), <END>
	const kopf = leer();
	kopf[0] = MATRIX_MARKE;
	META.forEach((m, i) => (kopf[i + 1] = m));
	kopf[DATEN + nS] = ENDE;
	zeilen.push({ zellen: kopf, stil: 'kopf' });

	// rows 1–6: the meta label of the COLUMNS in A, the columns' meta from column 8 on
	const spaltenMeta = (s: MatrixDef['spalten'][number]): Zelle[] => [
		s.name,
		s.kurz,
		'',
		true,
		s.generator,
		s.beschreibung,
	];
	META.forEach((m, i) => {
		const z = leer();
		z[0] = m;
		def.spalten.forEach((s, ci) => {
			const wert = spaltenMeta(s)[i];
			z[DATEN + ci] = i === 2 ? `c${ci}` : wert || undefined;
		});
		zeilen.push({ zellen: z, stil: 'blau' });
	});

	// row 7: blank
	zeilen.push({ zellen: leer(), stil: 'daten' });

	// rows 8…: a row's meta in columns 1–6, its cells from column 8 on
	def.zeilen.forEach((ze, ri) => {
		const z = leer();
		[ze.name, ze.kurz, `r${ri}`, true, ze.generator, ze.beschreibung].forEach((w, i) => {
			z[i + 1] = w === '' ? undefined : w;
		});
		def.spalten.forEach((_s, ci) => (z[DATEN + ci] = def.zellen[ri]?.[ci] || undefined));
		zeilen.push({ zellen: z, stil: 'daten' });
	});

	const ende = leer();
	ende[0] = ENDE;
	zeilen.push({ zellen: ende, stil: 'ende' });
	return zeilen;
}

// ---------------------------------------------------------------------------
//  Print — the diffable, greppable text form
// ---------------------------------------------------------------------------

function druckeMatrix(def: MatrixDef, m: Matrix, quelle: string): string {
	const out: string[] = [];
	const nZ = m.zeilen.length;
	const nS = m.spalten.length;
	const offen = m.zellen.flat().filter((z) => z.art === 'offen').length;
	const entschieden = nZ * nS - offen;
	out.push(`Tabelle ${def.blatt} — erzeugt von ${quelle}`);
	out.push(
		'Nicht von Hand bearbeiten; ein Handedit ist ein dokumentiertes Ereignis (test/nanook/README.md).',
	);
	out.push(
		`Matrix (${MATRIX_MARKE}): Zeile = Zustand, Spalte = Aktion; Zelle = „Reaktion; Wirkung; …" oder „offen:<Grund>" (Luecke). Leer ist verboten.`,
	);
	out.push('');
	out.push('='.repeat(100));
	out.push(
		`Blatt ${def.blatt} — ${nZ} Zeilen × ${nS} Spalten = ${nZ * nS} Zellen: ${entschieden} entschieden, ${offen} offen · Aufbau aus den ${m.aufbau === 'zeilen' ? 'Zeilen' : 'Spalten'} (ref::)`,
	);
	out.push('='.repeat(100));

	const achsen = (titel: string, achse: Matrix['zeilen'], praefix: 'r' | 'c') => {
		out.push(`${titel}:`);
		const wName = Math.max(...achse.map((a) => a.name.length));
		const wKurz = Math.max(...achse.map((a) => a.kurz.length));
		for (const a of achse) {
			out.push(
				`  ${`${praefix}${a.index}`.padEnd(4)} ${a.name.padEnd(wName)}  [${a.kurz.padEnd(wKurz)}]  ${a.generator.text}` +
					(a.beschreibung ? `\n${' '.repeat(7 + wName + wKurz + 5)}— ${a.beschreibung}` : ''),
			);
		}
		out.push('');
	};
	achsen(`Zeilen — ${def.zeilenTitel}`, m.zeilen, 'r');
	achsen(`Spalten — ${def.spaltenTitel}`, m.spalten, 'c');

	// the grid at a glance: the holes are what a matrix is for
	out.push('Raster (+ angenommen · - abgelehnt · o offen):');
	const wName = Math.max(...m.zeilen.map((a) => a.name.length));
	const wS = m.spalten.map((s) => Math.max(3, s.name.length));
	const mitte = (s: string, w: number) => {
		const l = Math.floor((w - s.length) / 2);
		return ' '.repeat(l) + s + ' '.repeat(w - s.length - l);
	};
	out.push(`  ${' '.repeat(wName)} | ${m.spalten.map((s, i) => mitte(s.name, wS[i])).join(' | ')}`);
	out.push(`  ${'-'.repeat(wName)}-+-${wS.map((w) => '-'.repeat(w)).join('-+-')}`);
	for (const ze of m.zeilen) {
		const marker = m.zellen[ze.index].map((z, i) =>
			mitte(z.art === 'offen' ? 'o' : z.reaktion === 'angenommen' ? '+' : '-', wS[i]),
		);
		out.push(`  ${ze.name.padEnd(wName)} | ${marker.join(' | ')}`);
	}
	out.push('');

	out.push('Zellen (r<Zeile>:c<Spalte> — nanooks Fallname):');
	for (const ze of m.zeilen) {
		for (const sp of m.spalten) {
			const z = m.zellen[ze.index][sp.index];
			out.push(`  r${ze.index}:c${sp.index}  ${ze.name} × ${sp.name}`);
			out.push(
				`         ${z.art === 'offen' ? `offen:${z.grund}` : [z.reaktion, ...z.wirkungen].join('; ')}`,
			);
		}
	}
	out.push('');
	return `${out.join('\n')}\n`;
}

/** Model → workbook rows + print; the reader's guards run over the produced grid first. */
export function baueMatrixAusgabe(def: MatrixDef, quelle: string): Ausgabe {
	if (def.zellen.length !== def.zeilen.length)
		throw new Error(
			`${def.blatt}: ${def.zellen.length} Zellzeilen fuer ${def.zeilen.length} Zeilen`,
		);
	def.zellen.forEach((z, i) => {
		if (z.length !== def.spalten.length)
			throw new Error(
				`${def.blatt}: Zeile „${def.zeilen[i].name}" hat ${z.length} Zellen fuer ${def.spalten.length} Spalten`,
			);
	});
	const zeilen = matrixZeilen(def);
	const raster = zeilen.map((z) => z.zellen.map(zellText));
	const m = leseMatrix(raster, def.blatt);
	const offen = m.zellen.flat().filter((z) => z.art === 'offen').length;
	return {
		name: def.blatt,
		zeilen,
		breiten: [...META_BREITEN, BLANK_BREITE, ...def.spalten.map(() => ZELLEN_BREITE), 8],
		deckung: `${m.zeilen.length} × ${m.spalten.length} = ${m.zeilen.length * m.spalten.length} Zellen, ${offen} offen`,
		ohneFall: [],
		text: druckeMatrix(def, m, quelle),
	};
}
