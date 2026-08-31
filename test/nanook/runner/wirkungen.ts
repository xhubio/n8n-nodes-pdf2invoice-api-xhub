/**
 * The effect vocabulary — what must be IN the result, beyond angenommen/abgelehnt.
 *
 *   typ::<documentType>                     resolved document type
 *   fehler::PDF2INV_<CODE>[@<feld>]         a check of severity error (assemble)
 *   warnung::PDF2INV_<CODE>[@<feld>]        a check of severity warning (assemble)
 *   fehler::keine · warnung::keine          no error / no warning at all (assemble)
 *   keine weiteren fehler                   closed world: every error code is one the case names (assemble)
 *   keine weiteren warnungen                same for warnings (assemble)
 *   fehlt::<name> · pflicht fehlt::<name>   name in missing[] / missingRequired[] (extract)
 *   fehlt::keine                            missing[] empty (extract)
 *   feld::<pfad>=<JSON-Literal|fehlt>       a value at a path; roots: assemble invoice.* / checks,
 *                                           extract document.* / fields.* / missingRequired
 *
 * A line ending in `: nein` is the negation (the writer appends it for an `e`
 * cell). `: nein` anywhere else is forbidden. An unknown effect is a violation,
 * never a silent pass — a typo must not protect the case it was meant to guard.
 * An unmeasurable effect (no body, wrong page object) is a violation too, even
 * when negated: no proof from an absence.
 */
import type { Check } from '../../../shared/checks';
import type { Antwort } from './laufer';

export const VOKABULAR =
	'typ::<documentType> · fehler::PDF2INV_<CODE>[@<feld>] · warnung::PDF2INV_<CODE>[@<feld>] · ' +
	'fehler::keine · warnung::keine · keine weiteren fehler · keine weiteren warnungen · ' +
	'fehlt::<name> · pflicht fehlt::<name> · fehlt::keine · feld::<pfad>=<JSON-Literal|fehlt>';

const NEIN = ': nein';

const PRAEFIXE = [
	'typ::',
	'fehler::',
	'warnung::',
	'pflicht fehlt::',
	'fehlt::',
	'feld::',
] as const;
const PHRASEN: readonly string[] = ['keine weiteren fehler', 'keine weiteren warnungen'];

/**
 * Is the line in the vocabulary — by SHAPE, before anything runs? The build
 * guards use it so a typo stops the build instead of surfacing as a violation
 * on every run. The runner still measures: an unknown effect is a violation.
 */
export function istBekannteWirkung(zeile: string): boolean {
	const { wirkung, fehler } = zerlege(zeile);
	if (fehler) return false;
	if (PHRASEN.includes(wirkung)) return true;
	const p = PRAEFIXE.find((x) => wirkung.startsWith(x));
	if (!p || wirkung.length === p.length) return false;
	return p !== 'feld::' || wirkung.includes('=');
}

const WURZELN: Record<string, readonly string[]> = {
	assemble: ['invoice', 'checks'],
	extract: ['document', 'fields', 'missingRequired'],
};

export interface Zerlegt {
	wirkung: string;
	soll: boolean;
	fehler?: string;
}

/** Splits the negation off the END of the line; `: nein` inside a value is an error. */
export function zerlege(zeile: string): Zerlegt {
	const soll = !zeile.endsWith(NEIN);
	const wirkung = soll ? zeile : zeile.slice(0, -NEIN.length);
	if (wirkung.includes(NEIN)) {
		return {
			wirkung,
			soll,
			fehler: `„${zeile}": „${NEIN}" ist in Werten verboten — es steht nur am Ende und verneint die Wirkung`,
		};
	}
	return { wirkung, soll };
}

type Messung = { erfuellt: boolean; befund: string } | { unmessbar: string } | { unbekannt: true };

type Pfadteil = string | number;

/** `invoice.taxSummary[0].taxRate` → ['invoice', 'taxSummary', 0, 'taxRate'] */
export function zerlegePfad(pfad: string): Pfadteil[] | undefined {
	const teile: Pfadteil[] = [];
	for (const segment of pfad.split('.')) {
		const m = segment.match(/^([^[\]]+)((?:\[\d+\])*)$/);
		if (!m) return undefined;
		teile.push(m[1]);
		for (const idx of m[2].matchAll(/\[(\d+)\]/g)) teile.push(Number(idx[1]));
	}
	return teile;
}

function lies(wurzel: unknown, teile: Pfadteil[]): { wert: unknown; endeBei?: string } {
	let wert: unknown = wurzel;
	for (let i = 0; i < teile.length; i++) {
		if (wert === null || wert === undefined) {
			return { wert: undefined, endeBei: String(teile[i - 1] ?? '(Wurzel)') };
		}
		wert = (wert as Record<string, unknown>)[String(teile[i])];
	}
	return { wert };
}

function gleich(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a !== typeof b || a === null || b === null) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	if (typeof a !== 'object') return false;
	const ka = Object.keys(a as object).sort();
	const kb = Object.keys(b as object).sort();
	if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
	return ka.every((k) =>
		gleich((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
	);
}

function checksVon(body: unknown): Check[] | undefined {
	const c = (body as { checks?: unknown } | undefined)?.checks;
	return Array.isArray(c) ? (c as Check[]) : undefined;
}

function liste(body: unknown, name: string): string[] | undefined {
	const l = (body as Record<string, unknown> | undefined)?.[name];
	return Array.isArray(l) ? l.map(String) : undefined;
}

const fmt = (c: Check) => `${c.code}${c.field ? `@${c.field}` : ''}`;

/** `PDF2INV_X@feld` → { code, feld } */
function codeUndFeld(s: string): { code: string; feld?: string } {
	const at = s.indexOf('@');
	return at < 0 ? { code: s } : { code: s.slice(0, at), feld: s.slice(at + 1) };
}

function checkWirkung(
	wirkung: string,
	praefix: 'fehler::' | 'warnung::',
	severity: Check['severity'],
	pageObject: string,
	antwort: Antwort,
): Messung {
	if (pageObject !== 'assemble') return { unmessbar: `${praefix} misst Checks — nur bei assemble` };
	const checks = checksVon(antwort.body);
	if (!checks) return { unmessbar: `die Antwort traegt keine checks (Status ${antwort.status})` };
	const treffer = checks.filter((c) => c.severity === severity);
	const gesucht = wirkung.slice(praefix.length).trim();
	if (gesucht === 'keine') {
		return {
			erfuellt: treffer.length === 0,
			befund: treffer.length ? `gemeldet: ${treffer.map(fmt).join(', ')}` : `keine ${severity}`,
		};
	}
	const { code, feld } = codeUndFeld(gesucht);
	const da = treffer.some((c) => c.code === code && (feld === undefined || c.field === feld));
	return {
		erfuellt: da,
		befund: treffer.length ? `gemeldet: ${treffer.map(fmt).join(', ')}` : `keine ${severity}`,
	};
}

function geschlosseneWelt(
	severity: Check['severity'],
	genannt: Set<string>,
	pageObject: string,
	antwort: Antwort,
): Messung {
	if (pageObject !== 'assemble') return { unmessbar: 'misst Checks — nur bei assemble' };
	const checks = checksVon(antwort.body);
	if (!checks) return { unmessbar: `die Antwort traegt keine checks (Status ${antwort.status})` };
	const fremd = checks.filter((c) => c.severity === severity && !genannt.has(c.code));
	return {
		erfuellt: fremd.length === 0,
		befund: fremd.length
			? `nicht genannt: ${fremd.map(fmt).join(', ')}`
			: `alle ${severity}s genannt (${[...genannt].join(', ') || 'keine'})`,
	};
}

function messe(
	wirkung: string,
	pageObject: string,
	antwort: Antwort,
	genannt: { fehler: Set<string>; warnungen: Set<string> },
): Messung {
	if (wirkung.startsWith('typ::')) {
		const erwartet = wirkung.slice('typ::'.length).trim();
		const b = antwort.body as { documentType?: unknown; document?: { type?: unknown } } | undefined;
		const typ = pageObject === 'assemble' ? b?.documentType : b?.document?.type;
		if (typeof typ !== 'string') {
			return { unmessbar: `die Antwort traegt keinen Belegtyp (Status ${antwort.status})` };
		}
		return { erfuellt: typ === erwartet, befund: `Typ ist ${typ}` };
	}

	if (wirkung.startsWith('fehler::')) {
		return checkWirkung(wirkung, 'fehler::', 'error', pageObject, antwort);
	}
	if (wirkung.startsWith('warnung::')) {
		return checkWirkung(wirkung, 'warnung::', 'warning', pageObject, antwort);
	}
	if (wirkung === 'keine weiteren fehler') {
		return geschlosseneWelt('error', genannt.fehler, pageObject, antwort);
	}
	if (wirkung === 'keine weiteren warnungen') {
		return geschlosseneWelt('warning', genannt.warnungen, pageObject, antwort);
	}

	if (wirkung.startsWith('pflicht fehlt::') || wirkung.startsWith('fehlt::')) {
		if (pageObject !== 'extract') return { unmessbar: 'fehlt:: liest missing[] — nur bei extract' };
		const pflicht = wirkung.startsWith('pflicht fehlt::');
		const name = wirkung.slice(pflicht ? 'pflicht fehlt::'.length : 'fehlt::'.length).trim();
		const werte = liste(antwort.body, pflicht ? 'missingRequired' : 'missing');
		if (!werte)
			return { unmessbar: `die Antwort traegt kein ${pflicht ? 'missingRequired' : 'missing'}` };
		if (name === 'keine' && !pflicht) {
			return {
				erfuellt: werte.length === 0,
				befund: werte.length ? `fehlt: ${werte.join(', ')}` : 'nichts fehlt',
			};
		}
		return {
			erfuellt: werte.includes(name),
			befund: werte.length ? `fehlt: ${werte.join(', ')}` : 'nichts fehlt',
		};
	}

	if (wirkung.startsWith('feld::')) {
		const rest = wirkung.slice('feld::'.length);
		const eq = rest.indexOf('=');
		if (eq < 0) return { unmessbar: 'feld:: braucht die Form feld::<pfad>=<JSON-Literal|fehlt>' };
		const pfad = rest.slice(0, eq).trim();
		const literal = rest.slice(eq + 1).trim();
		const teile = zerlegePfad(pfad);
		if (!teile)
			return { unmessbar: `Pfad „${pfad}" ist nicht lesbar (erlaubt: a.b, a[0], a.length)` };
		const wurzeln = WURZELN[pageObject];
		if (!wurzeln) return { unmessbar: `unbekanntes Page-Object „${pageObject}"` };
		if (!wurzeln.includes(String(teile[0]))) {
			return {
				unmessbar: `Wurzel „${teile[0]}" — bei ${pageObject} erlaubt: ${wurzeln.join(', ')}`,
			};
		}
		if (antwort.body === undefined)
			return { unmessbar: `die Antwort traegt keinen Body (Status ${antwort.status})` };
		const { wert, endeBei } = lies(antwort.body, teile);
		if (literal === 'fehlt') {
			return {
				erfuellt: wert === undefined || wert === null,
				befund: wert === undefined || wert === null ? 'fehlt' : `ist ${JSON.stringify(wert)}`,
			};
		}
		let erwartet: unknown;
		try {
			erwartet = JSON.parse(literal);
		} catch {
			return {
				unmessbar: `„${literal}" ist kein JSON-Literal (Zeichenketten in Anfuehrungszeichen)`,
			};
		}
		if (wert === undefined) {
			return { erfuellt: false, befund: endeBei ? `Pfad endet bei „${endeBei}"` : 'fehlt' };
		}
		return { erfuellt: gleich(wert, erwartet), befund: `ist ${JSON.stringify(wert)}` };
	}

	return { unbekannt: true };
}

/** Codes named by the positive `fehler::`/`warnung::` lines — the closed world of the case. */
function genannteCodes(erwartet: string[], praefix: 'fehler::' | 'warnung::'): Set<string> {
	const out = new Set<string>();
	for (const zeile of erwartet) {
		const { wirkung, soll } = zerlege(zeile);
		if (!soll || !wirkung.startsWith(praefix)) continue;
		const { code } = codeUndFeld(wirkung.slice(praefix.length).trim());
		if (code !== 'keine') out.add(code);
	}
	return out;
}

/** Checks every expected effect; returns the violations in plain text (empty = all hold). */
export function pruefeWirkungen(request: {
	pageObject: string;
	erwartet: string[];
	antwort: Antwort;
}): string[] {
	const { pageObject, erwartet, antwort } = request;
	const genannt = {
		fehler: genannteCodes(erwartet, 'fehler::'),
		warnungen: genannteCodes(erwartet, 'warnung::'),
	};
	const verstoesse: string[] = [];
	for (const zeile of erwartet) {
		const { wirkung, soll, fehler } = zerlege(zeile);
		if (fehler) {
			verstoesse.push(fehler);
			continue;
		}
		const m = messe(wirkung, pageObject, antwort, genannt);
		if ('unbekannt' in m) {
			verstoesse.push(`Wirkung „${wirkung}" kennt der Laeufer nicht — Vokabular: ${VOKABULAR}`);
		} else if ('unmessbar' in m) {
			verstoesse.push(`„${zeile}" ist nicht messbar: ${m.unmessbar}`);
		} else if (m.erfuellt !== soll) {
			verstoesse.push(
				soll
					? `„${wirkung}" trat NICHT ein (${m.befund})`
					: `„${wirkung}" trat ein, obwohl sie es nicht sollte (${m.befund})`,
			);
		}
	}
	return verstoesse;
}
