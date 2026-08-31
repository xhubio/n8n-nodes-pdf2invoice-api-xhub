/**
 * What a table says, with roles — the shape both readers produce and
 * `baueSuite` (build/suites.mts) turns into a suite:
 *
 *   `<DECISION_TABLE>`  → leseEntscheidungstabelle (build/suites.mts)
 *   `<MATRIX_TABLE>`    → leseMatrix + matrixZuStruktur (runner/matrix.ts)
 *
 * A `Fall` names the chosen Sekundärdaten classes, the Primärdaten cells in
 * table order (directives unresolved), the reaction and the expected effects.
 */

export interface Klasse {
	name: string;
	wert: string;
	/** 0-based row in the sheet */
	zeile: number;
}

export interface Feld {
	name: string;
	rolle: 'sekundaer' | 'primaer';
	klassen: Klasse[];
}

export interface Wahl {
	feld: string;
	klasse: string;
	/** the cell text — a literal, a directive, or `offen:<grund>` */
	wert: string;
}

export interface Fall {
	name: string;
	/** 1-based Excel column of the case (decision: its column; matrix: the cell's column) */
	spalte: number;
	beschreibung?: string;
	tags: string[];
	sekundaer: Wahl[];
	primaer: Wahl[];
	reaktion: string;
	wirkungen: string[];
}

export interface Struktur {
	blatt: string;
	felder: Feld[];
	faelle: Fall[];
	ohneFall: Array<{ feld: string; klasse: string }>;
}
