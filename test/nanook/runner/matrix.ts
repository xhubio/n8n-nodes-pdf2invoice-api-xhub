/**
 * `<MATRIX_TABLE>` → Struktur.
 *
 *   | Question                 | Form                                            |
 *   |--------------------------|-------------------------------------------------|
 *   | What IS a thing?         | decision table (equivalence classes)            |
 *   | What BECOMES of it?      | matrix (row = state, column = action, cell = outcome) |
 *
 * The gain is the holes in the grid: a pair nobody has looked at is a cell,
 * and a grid is something you can see. So — unlike nanook, which reads an
 * empty cell as "not foreseen" — an EMPTY CELL THROWS here. "Not foreseen"
 * and "nobody looked" are identical in a table, and both readings cost:
 * as "must reject" a half-filled matrix invents findings, as "don't care"
 * it turns 17 unchecked pairs into a green run.
 *
 * Geometry — exactly nanook's ParserMatrix, so the same sheet counts the
 * same cases there (build/suites.mts cross-checks):
 *
 *   A1                      `<MATRIX_TABLE>`
 *   row 0, columns 1–6      meta labels of the ROWS:    name shortName position execute generator description
 *   column 0, rows 1–6      meta labels of the COLUMNS: the same six, literally
 *   row 7 / column 7        blank (nanook: `idx++` twice after description)
 *   from row 8 / column 8   the grid; a column's meta stands in rows 1–6 of its
 *                           column, a row's meta in columns 1–6 of its row
 *   `<END>`                 TWICE: row 0 after the last column, column 0 after
 *                           the last row — one missing, nanook skips the sheet silently
 *
 * Cell syntax: `angenommen|abgelehnt; <wirkung>; <wirkung> …` (vocabulary of
 * wirkungen.ts, `: nein` negates) — or `offen:<grund>` for an undecided pair
 * (a gap: the input is known, the verdict is not).
 *
 * Generator syntax (meta line `generator`): `ref::<Tabelle>::<Fall>` names
 * the base state — the case of a decision table, so a field added there is
 * inherited by every cell; `feld=wert; feld=wert` sets fields on top of it
 * (a value is a literal or a directive, as everywhere; a field known to
 * basiszustaende.ts sets a Sekundärdaten class). Exactly ONE axis carries
 * the `ref::` in every element (the setup axis); the other carries only
 * assignments (the action). Neither → the reader would build the base itself
 * and become a second source; both → unclear what is set up and what applied.
 */
import { SEKUNDAERDATEN, pruefeSekundaerdatum } from './basiszustaende';
import { resolveDirective } from './direktiven';
import { offeneStelle } from './luecke';
import type { Fall, Struktur, Wahl } from './struktur';
import { VOKABULAR, istBekannteWirkung } from './wirkungen';
import type { Raster } from './zellraster';

export const MATRIX_MARKE = '<MATRIX_TABLE>';
export const ENDE = '<END>';
/** The six meta lines, in nanook's order — checked literally. */
export const META = [
	'name',
	'shortName',
	'position',
	'execute',
	'generator',
	'description',
] as const;
/** 0-based row AND column where the grid starts: six meta lines, one blank line. */
export const DATEN = 8;

export interface Ref {
	tabelle: string;
	fall: string;
}

export interface Zuweisung {
	feld: string;
	wert: string;
}

export interface Generator {
	text: string;
	ref?: Ref;
	zuweisungen: Zuweisung[];
}

export interface Achse {
	/** 0-based index within its axis */
	index: number;
	name: string;
	kurz: string;
	position: string;
	generator: Generator;
	beschreibung: string;
}

export type Zelle =
	| { art: 'entschieden'; reaktion: 'angenommen' | 'abgelehnt'; wirkungen: string[] }
	| { art: 'offen'; grund: string };

export interface Matrix {
	blatt: string;
	zeilen: Achse[];
	spalten: Achse[];
	/** [zeile][spalte] */
	zellen: Zelle[][];
	/** the axis whose generator carries the `ref::` — the base state */
	aufbau: 'zeilen' | 'spalten';
}

const REAKTIONEN = ['angenommen', 'abgelehnt'] as const;
const REF = /^ref::([^:;=]+)::([^:;=]+)$/;
const FELD = /^[A-Za-z_][\w.]*$/;

/** Excel address of a 0-based cell — for messages. */
export function adresse(r: number, c: number): string {
	let rest = c;
	let out = '';
	do {
		out = String.fromCharCode(65 + (rest % 26)) + out;
		rest = Math.floor(rest / 26) - 1;
	} while (rest >= 0);
	return `${out}${r + 1}`;
}

/** `reaktion; wirkung; …` or `offen:<grund>`. Throws on anything else. */
export function zerlegeZelle(text: string): Zelle {
	const t = text.trim();
	const grund = offeneStelle(t);
	if (grund !== undefined) return { art: 'offen', grund };
	const teile = t
		.split(';')
		.map((x) => x.trim())
		.filter(Boolean);
	if (!teile.length) throw new Error('leere Zelle — eine Matrixzelle ist nie leer');
	const reaktionen = teile.filter((x): x is (typeof REAKTIONEN)[number] =>
		(REAKTIONEN as readonly string[]).includes(x),
	);
	if (reaktionen.length !== 1) {
		throw new Error(
			`${reaktionen.length} Reaktionen (${REAKTIONEN.join('|')}) — genau eine je Zelle, dann die Wirkungen mit „;" getrennt`,
		);
	}
	const wirkungen = teile.filter((x) => !(REAKTIONEN as readonly string[]).includes(x));
	for (const w of wirkungen) {
		if (!istBekannteWirkung(w)) {
			throw new Error(`Wirkung „${w}" ist nicht im Vokabular: ${VOKABULAR}`);
		}
	}
	return { art: 'entschieden', reaktion: reaktionen[0], wirkungen };
}

/** `ref::Tabelle::Fall; feld=wert; …` — at most one ref, every field once. Throws on anything else. */
export function zerlegeGenerator(text: string): Generator {
	const teile = text
		.split(';')
		.map((x) => x.trim())
		.filter(Boolean);
	if (!teile.length) throw new Error('Generator leer — ref::<Tabelle>::<Fall> oder feld=wert');
	let ref: Ref | undefined;
	const zuweisungen: Zuweisung[] = [];
	for (const teil of teile) {
		const r = teil.match(REF);
		if (r) {
			if (ref) throw new Error(`zwei Referenzen im Generator „${text}" — eine Basis je Achse`);
			ref = { tabelle: r[1].trim(), fall: r[2].trim() };
			continue;
		}
		const eq = teil.indexOf('=');
		if (eq < 0) {
			throw new Error(
				`„${teil}" ist weder ref::<Tabelle>::<Fall> noch feld=wert (Generator „${text}")`,
			);
		}
		const feld = teil.slice(0, eq).trim();
		const wert = teil.slice(eq + 1).trim();
		if (!FELD.test(feld)) throw new Error(`„${feld}" ist kein Feldname (Generator „${text}")`);
		if (!wert)
			throw new Error(`„${feld}=" ohne Wert — gen::blank fuer „fehlt" (Generator „${text}")`);
		if (zuweisungen.some((z) => z.feld === feld))
			throw new Error(`Feld „${feld}" zweimal im Generator „${text}"`);
		zuweisungen.push({ feld, wert });
	}
	return { text, ref, zuweisungen };
}

/**
 * Reads the geometry and the syntax of a matrix sheet — every guard throws
 * with the cell address. The semantics (the referenced case exists, marks are
 * known) are checked in `matrixZuStruktur`, where the resolver is.
 */
export function leseMatrix(raster: Raster, blatt: string): Matrix {
	const z = (r: number, c: number): string => raster[r]?.[c] ?? '';
	// explicit annotation: only then does TS narrow after `if (…) fehler(…)`
	const fehler: (m: string) => never = (m) => {
		throw new Error(`${blatt}: ${m}`);
	};
	const hoehe = raster.length;
	const breite = Math.max(0, ...raster.map((r) => r.length));

	if (z(0, 0) !== MATRIX_MARKE) {
		fehler(
			`A1 ist „${z(0, 0)}", nicht ${MATRIX_MARKE} — eine Entscheidungstabelle liest leseEntscheidungstabelle`,
		);
	}
	// The labels literally: with anything else every following index is shifted,
	// and the result is a plausible-looking matrix with the wrong names, not an error.
	for (const [i, m] of META.entries()) {
		if (z(0, i + 1) !== m)
			fehler(`${adresse(0, i + 1)} ist „${z(0, i + 1)}", erwartet das Zeilen-Meta „${m}"`);
		if (z(i + 1, 0) !== m)
			fehler(`${adresse(i + 1, 0)} ist „${z(i + 1, 0)}", erwartet das Spalten-Meta „${m}"`);
	}
	// nanook skips row 8 and column H without reading them — a value there is lost silently
	for (let c = 0; c < breite; c++) {
		if (z(DATEN - 1, c))
			fehler(`${adresse(DATEN - 1, c)} = „${z(DATEN - 1, c)}" — Zeile ${DATEN} bleibt leer`);
	}
	for (let r = 0; r < hoehe; r++) {
		if (z(r, DATEN - 1))
			fehler(
				`${adresse(r, DATEN - 1)} = „${z(r, DATEN - 1)}" — Spalte ${adresse(0, DATEN - 1).replace(/\d+$/, '')} bleibt leer`,
			);
	}

	let spaltenEnde = -1;
	for (let c = DATEN; c < breite; c++) {
		if (z(0, c) === ENDE) {
			spaltenEnde = c;
			break;
		}
	}
	let zeilenEnde = -1;
	for (let r = DATEN; r < hoehe; r++) {
		if (z(r, 0) === ENDE) {
			zeilenEnde = r;
			break;
		}
	}
	if (spaltenEnde < 0 || zeilenEnde < 0) {
		fehler(
			`Endmarken unvollstaendig (Zeile 1: ${spaltenEnde < 0 ? 'fehlt' : adresse(0, spaltenEnde)}, Spalte A: ${zeilenEnde < 0 ? 'fehlt' : adresse(zeilenEnde, 0)}). ` +
				`${ENDE} steht ZWEIMAL: in Zeile 1 hinter der letzten Spalte UND in Spalte A unter der letzten Zeile — fehlt eine, ueberspringt nanook das Blatt still`,
		);
	}
	if (spaltenEnde === DATEN) fehler('keine Spalte — die Matrix hat keine Aktionen');
	if (zeilenEnde === DATEN) fehler('keine Zeile — die Matrix hat keine Zustaende');

	const achse = (
		lies: (i: number) => string,
		index: number,
		wo: string,
		art: 'Zeile' | 'Spalte',
	): Achse => {
		const [name, kurz, position, execute, generator, beschreibung] = META.map((_m, i) => lies(i));
		if (!name) fehler(`${wo}: ${art} ohne name — nanook liesse sie still weg`);
		if (execute.toLowerCase() !== 'true') {
			fehler(
				`${wo}: execute ist „${execute}", erwartet true — eine ${art}, die nicht laeuft, steht nicht in der Matrix`,
			);
		}
		let gen: Generator;
		try {
			gen = zerlegeGenerator(generator);
		} catch (e) {
			fehler(`${wo} (${art} „${name}"): ${(e as Error).message}`);
		}
		return { index, name, kurz, position, generator: gen, beschreibung };
	};

	const spalten: Achse[] = [];
	for (let c = DATEN; c < spaltenEnde; c++) {
		spalten.push(achse((i) => z(i + 1, c), c - DATEN, adresse(1, c), 'Spalte'));
	}
	const zeilen: Achse[] = [];
	for (let r = DATEN; r < zeilenEnde; r++) {
		zeilen.push(achse((i) => z(r, i + 1), r - DATEN, adresse(r, 1), 'Zeile'));
	}
	for (const a of [zeilen, spalten]) {
		const namen = new Set<string>();
		for (const e of a) {
			if (namen.has(e.name)) fehler(`„${e.name}" kommt zweimal in einer Achse vor`);
			namen.add(e.name);
		}
	}

	// Exactly one axis is the base (carries `ref::` in every element) — which one, the table decides.
	const zeilenRef = zeilen.filter((e) => e.generator.ref).length;
	const spaltenRef = spalten.filter((e) => e.generator.ref).length;
	const alleZeilen = zeilenRef === zeilen.length;
	const alleSpalten = spaltenRef === spalten.length;
	if ((zeilenRef && !alleZeilen) || (spaltenRef && !alleSpalten)) {
		fehler(
			`eine Achse verweist ganz oder gar nicht (Zeilen ${zeilenRef}/${zeilen.length}, Spalten ${spaltenRef}/${spalten.length} mit ref::)`,
		);
	}
	if (!alleZeilen && !alleSpalten) {
		fehler(
			'KEINE Achse verweist auf eine Entscheidungstabelle — die Achse, die den Ausgangszustand benennt, ' +
				'traegt ref::<Tabelle>::<Fall>; sonst baute der Leser den Aufbau selbst und wuerde zur zweiten Quelle',
		);
	}
	if (alleZeilen && alleSpalten) {
		fehler(
			'BEIDE Achsen verweisen auf Entscheidungstabellen — dann ist nicht entscheidbar, was aufgebaut und was darauf angewandt wird; eine Achse traegt nur feld=wert',
		);
	}

	const offen: string[] = [];
	const zellen: Zelle[][] = zeilen.map((ze) =>
		spalten.map((sp) => {
			const r = DATEN + ze.index;
			const c = DATEN + sp.index;
			const text = z(r, c);
			if (!text) {
				offen.push(`${adresse(r, c)}  ${ze.name} × ${sp.name}`);
				return { art: 'offen', grund: '(leer)' };
			}
			try {
				return zerlegeZelle(text);
			} catch (e) {
				return fehler(`${adresse(r, c)} (${ze.name} × ${sp.name}): ${(e as Error).message}`);
			}
		}),
	);
	if (offen.length) {
		fehler(
			`${offen.length} von ${zeilen.length * spalten.length} Zellen sind leer — also unentschieden:\n  ${offen.join('\n  ')}\n` +
				'Eine leere Zelle ist hier KEINE Aussage. Entschieden: „angenommen|abgelehnt; wirkung; …"; ' +
				'noch offen: „offen:<grund>" (zaehlt als Luecke, nie als gruen).',
		);
	}

	return { blatt, zeilen, spalten, zellen, aufbau: alleZeilen ? 'zeilen' : 'spalten' };
}

/**
 * Matrix → cases. Base = the referenced decision-table case (its Sekundär- and
 * Primärdaten), then the setup axis's assignments, then the action axis's.
 * Case name = nanook's `r<i>:c<j>`; the description carries `<Zeile> × <Spalte>`.
 */
export function matrixZuStruktur(
	m: Matrix,
	aufloeser: (ref: Ref, wo: string) => Fall,
	spalteVon: (ci: number) => number = (ci) => DATEN + ci + 1,
): Struktur {
	const faelle: Fall[] = [];
	const wende = (sekundaer: Wahl[], primaer: Wahl[], zu: Zuweisung, wo: string): void => {
		const ziel = zu.feld in SEKUNDAERDATEN ? sekundaer : primaer;
		if (ziel === sekundaer) pruefeSekundaerdatum(zu.feld, zu.wert);
		// an unknown mark or prefix throws here, not at run time
		else if (offeneStelle(zu.wert) === undefined) {
			try {
				resolveDirective(zu.wert);
			} catch (e) {
				throw new Error(`${m.blatt}: ${wo}: ${(e as Error).message}`);
			}
		}
		const wahl: Wahl = { feld: zu.feld, klasse: zu.wert, wert: zu.wert };
		const i = ziel.findIndex((w) => w.feld === zu.feld);
		if (i >= 0) ziel[i] = wahl;
		else ziel.push(wahl);
	};

	for (const ze of m.zeilen) {
		for (const sp of m.spalten) {
			const [aufbau, aktion] = m.aufbau === 'zeilen' ? [ze, sp] : [sp, ze];
			const name = `r${ze.index}:c${sp.index}`;
			const wo = `${name} (${ze.name} × ${sp.name})`;
			const basis = aufloeser(aufbau.generator.ref as Ref, wo);
			const offenInBasis = [...basis.sekundaer, ...basis.primaer].find(
				(w) => offeneStelle(w.wert) !== undefined,
			);
			if (offenInBasis) {
				throw new Error(
					`${m.blatt}: ${wo}: die Basis ${aufbau.generator.text} traegt selbst eine Luecke (${offenInBasis.feld}) — jede Zelle waere eine`,
				);
			}
			const sekundaer = basis.sekundaer.map((w) => ({ ...w }));
			const primaer = basis.primaer.map((w) => ({ ...w }));
			for (const zu of aufbau.generator.zuweisungen) wende(sekundaer, primaer, zu, wo);
			for (const zu of aktion.generator.zuweisungen) wende(sekundaer, primaer, zu, wo);

			const zelle = m.zellen[ze.index][sp.index];
			const offenImEingang = [...sekundaer, ...primaer].some(
				(w) => offeneStelle(w.wert) !== undefined,
			);
			const tags: string[] = [];
			let reaktion: string;
			let wirkungen: string[];
			if (zelle.art === 'offen') {
				// an open verdict: the reaction is a placeholder, the case is skipped with its reason
				reaktion = 'angenommen';
				wirkungen = [`offen:${zelle.grund}`];
				tags.push('luecke');
			} else {
				reaktion = zelle.reaktion;
				wirkungen = zelle.wirkungen;
				tags.push(zelle.reaktion === 'angenommen' ? 'valid' : 'negative');
				if (offenImEingang) tags.push('luecke');
			}
			const beschreibungen = [ze.beschreibung, sp.beschreibung].filter(Boolean);
			faelle.push({
				name,
				spalte: spalteVon(sp.index),
				beschreibung:
					`${ze.name} × ${sp.name}` +
					(beschreibungen.length ? ` — ${beschreibungen.join(' · ')}` : ''),
				tags,
				sekundaer,
				primaer,
				reaktion,
				wirkungen,
			});
		}
	}
	return { blatt: m.blatt, felder: [], faelle, ohneFall: [] };
}
