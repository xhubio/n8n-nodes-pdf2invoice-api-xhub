/**
 * The scaffold model — what a sheet definition (`build/*.mts`) says, and the
 * row form the writer in `tabellen.mts` turns it into. Types and two helpers,
 * nothing that runs.
 */

// ---------------------------------------------------------------------------
//  Decision table (ParserDecision layout)
// ---------------------------------------------------------------------------

export interface Klasse {
	name: string;
	/** Cell D: literal, directive (`zahl::`, `gen::blank`, `marke::`) or `offen:<grund>`. */
	wert: string;
	kommentar: string;
}

export interface Feld {
	name: string;
	kommentar?: string;
	klassen: Klasse[];
}

export interface Sektion {
	name: string;
	rolle: 'sekundaer' | 'primaer';
	felder: Feld[];
}

export interface Spalte {
	name: string;
	beschreibung: string;
	/** field → chosen class (`x`; `a` when the field also lists `egal` classes) */
	wahl: Record<string, string>;
	/** field → classes that are indifferent for this case (`e`). Only VALID classes, only in negative columns. */
	egal?: Record<string, string[]>;
	reaktion: 'angenommen' | 'abgelehnt';
	/** effect rows: a name = `x`, `[name, 'e']` = must NOT happen (`<name>: nein` in the suite) */
	wirkungen: Array<string | [string, 'e']>;
	tags: string[];
}

export interface Tabelle {
	blatt: string;
	sektionen: Sektion[];
	reaktionen: Array<{ name: string; bedeutung: string }>;
	/** row order of the effect section; every effect a column uses must be listed */
	wirkungen: string[];
	tags: string[];
	spalten: Spalte[];
}

export const k = (name: string, wert: string, kommentar = ''): Klasse => ({
	name,
	wert,
	kommentar,
});

/** The effect rows in order of first use over the columns — for a sheet that does not order them by hand. */
export function wirkungenVon(spalten: Spalte[]): string[] {
	const out: string[] = [];
	for (const s of spalten) {
		for (const w of s.wirkungen) {
			const name = typeof w === 'string' ? w : w[0];
			if (!out.includes(name)) out.push(name);
		}
	}
	return out;
}

// ---------------------------------------------------------------------------
//  Matrix (ParserMatrix layout) — geometry and syntax in runner/matrix.ts
// ---------------------------------------------------------------------------

export interface MatrixAchse {
	name: string;
	/** meta `shortName` */
	kurz: string;
	/** meta `generator`: `ref::<Tabelle>::<Fall>; feld=wert; …` (setup axis) or `feld=wert; …` (action axis) */
	generator: string;
	beschreibung: string;
}

export interface Matrix {
	blatt: string;
	/** what the rows are, for the print */
	zeilenTitel: string;
	/** what the columns are, for the print */
	spaltenTitel: string;
	zeilen: MatrixAchse[];
	spalten: MatrixAchse[];
	/** [zeile][spalte] — `reaktion; wirkung; …` or `offen:<grund>`; every cell filled */
	zellen: string[][];
}

// ---------------------------------------------------------------------------
//  Sheet output — rows the writer puts into the workbook, plus the print text
// ---------------------------------------------------------------------------

export type Zelle = string | number | boolean | { formula: string } | undefined;
export type Stil = 'kopf' | 'blau' | 'daten' | 'summe' | 'gruen' | 'ende';

export interface Zeile {
	zellen: Zelle[];
	stil: Stil;
	/** print form of the formula cells (computed here, exceljs writes no results) */
	text?: string[];
	prozent?: number[];
}

export interface Ausgabe {
	name: string;
	zeilen: Zeile[];
	/** column widths, one per sheet column */
	breiten: number[];
	/** columns from this index on are centred (marker columns); undefined = none */
	zentriertAb?: number;
	/** one line for the console: cases and coverage */
	deckung: string;
	ohneFall: Array<{ feld: string; klasse: string }>;
	/** the `.print.txt` */
	text: string;
}
