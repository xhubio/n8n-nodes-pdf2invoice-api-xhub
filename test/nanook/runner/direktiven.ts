/**
 * Resolve the directives of a table cell into real values.
 *
 * A suite carries directives, not values: `gen::blank`, `zahl::119`,
 * `bool::true`, `marke::positionen19`. Whoever resolves only part of them
 * sends the rest as text — and that invents findings that do not exist
 * (`"zahl::119"` as a string fails every number check). So there is ONE
 * resolver, and an unknown prefix THROWS instead of passing as text.
 *
 * `offen:<grund>` is not a directive (single colon) — the adapter turns it
 * into a gap before anything runs (`luecke.ts`).
 */
import { MARKEN } from './marken';

const PREFIXES = ['gen::', 'zahl::', 'bool::', 'marke::'];

const WORDS = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor'.split(
	' ',
);

/** A text of EXACTLY this length — for boundary cases at `max(n)`. */
export function textOfLength(n: number): string {
	let out = '';
	let i = 0;
	while (out.length < n) out += (out ? ' ' : '') + WORDS[i++ % WORDS.length];
	out = out.slice(0, n);
	// never end on a space: a `.trim()` in the code under test would shorten it
	if (out.endsWith(' ')) out = `${out.slice(0, -1)}x`;
	if (out.length !== n) throw new Error(`textOfLength(${n}) lieferte ${out.length} Zeichen`);
	return out;
}

/**
 * Resolves one cell.
 *
 * - `undefined` means "do not set the field" (not "set it to null").
 * - `marke::<name>` is looked up in the catalogue and deep-cloned; unknown → throws.
 */
export function resolveDirective(
	value: unknown,
	marken: Record<string, unknown> = MARKEN,
): unknown {
	if (value === null || value === undefined) return undefined;
	if (typeof value !== 'string') return value;
	const s = value;

	if (s === 'gen::blank') return undefined;

	const empty = s.match(/^gen::blank:(\d+)$/);
	// not the same as gen::blank: `min(1)` counts characters, not content
	if (empty) return ' '.repeat(Number(empty[1]));

	const text = s.match(/^gen::text:(\d+)$/);
	if (text) return textOfLength(Number(text[1]));

	const numeric = s.match(/^zahl::(-?\d+(?:\.\d+)?)$/);
	if (numeric) return Number(numeric[1]);

	// booleans need a prefix like numbers do — a bare 'true' is a legal TEXT
	const bool = s.match(/^bool::(true|false)$/);
	if (bool) return bool[1] === 'true';

	if (s.startsWith('marke::')) {
		const name = s.slice('marke::'.length).trim();
		if (!Object.prototype.hasOwnProperty.call(marken, name)) {
			throw new Error(
				`Unbekannte Marke „${name}" — der Katalog (runner/marken.ts) kennt: ${Object.keys(marken).join(', ')}`,
			);
		}
		return structuredClone(marken[name]);
	}

	if (PREFIXES.some((p) => s.startsWith(p)) || s.includes('::')) {
		throw new Error(
			`Unaufgeloeste Direktive „${s}" — dieser Aufloeser kennt das Praefix nicht. Sie als Text ` +
				'durchzulassen hiesse, einen Befund zu erfinden. Bekannt: ' +
				PREFIXES.join(', '),
		);
	}
	return s;
}

/** Resolve all fields of a case; fields resolving to `undefined` are left out. */
export function resolveFields(
	fields: Record<string, unknown>,
	marken: Record<string, unknown> = MARKEN,
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [name, value] of Object.entries(fields)) {
		const w = resolveDirective(value, marken);
		if (w !== undefined) out[name] = w;
	}
	return out;
}
