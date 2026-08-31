/**
 * pdf2invoice at the LIBRARY boundary — `extractDocuments` and `assembleInvoice`
 * called in-process. Everything that distinguishes this application from
 * another lives here; the runner in `laufer.ts` knows none of it.
 *
 * Status mapping (plan, decision F):
 *   normal                          → `status: 0`   (no HTTP statement)
 *   the function under test throws  → `{ accepted: false, status: 500 }` — an expected
 *                                     rejection becomes red: a rule violation is not a crash
 *   table/adapter defect            → throws (unknown mark, page object, secondary class)
 *   a cell `offen:<grund>`          → FehlendesEingangsdatum before anything is called
 *
 * `body` has the shape of the node item the operation emits, so a later n8n
 * adapter (stage 2) returns the same body and the same effects apply.
 */
import { assembleInvoice, type AssembleResult } from '../../../shared/assemble';
import { extractDocuments, missingRequired } from '../../../shared/extract';
import { getPreset } from '../../../shared/presets';
import { compileRules } from '../../../shared/rules';
import { basiszustandFuer } from './basiszustaende';
import { resolveDirective } from './direktiven';
import type { Antwort, Application } from './laufer';
import { FehlendesEingangsdatum, offeneStelle } from './luecke';
import { pruefeWirkungen } from './wirkungen';

export const SEITEN = ['assemble', 'extract'] as const;

const defekt = (e: unknown): Antwort => ({
	accepted: false,
	status: 500,
	message: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
});

/** Throws the gap for `offen:` cells, resolves directives, drops absent fields. */
function aufgeloest(fields: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [name, roh] of Object.entries(fields)) {
		const grund = offeneStelle(roh);
		if (grund) throw new FehlendesEingangsdatum(`${name}: ${grund}`);
		const wert = resolveDirective(roh);
		if (wert !== undefined) out[name] = wert;
	}
	return out;
}

async function assemble(
	fields: Record<string, unknown>,
	basis: Record<string, string>,
): Promise<Antwort> {
	const werte = aufgeloest(fields);
	const b = basiszustandFuer(basis);
	for (const k of ['verkaeufer', 'kundentabelle', 'vorgabe'] as const) {
		if (!(k in basis)) {
			throw new Error(
				`pdf2invoice/assemble: Sekundaerdatum „${k}" fehlt im Basiszustand des Falls`,
			);
		}
	}
	let result: AssembleResult;
	try {
		result = assembleInvoice({
			fields: werte,
			seller: b.seller as NonNullable<typeof b.seller>,
			customers: b.customers,
			defaults: b.defaults,
		});
	} catch (e) {
		return defekt(e);
	}
	const errors = result.checks.filter((c) => c.severity === 'error');
	return {
		accepted: result.ok,
		status: 0,
		message: errors.length
			? errors
					.map((c) => `[${c.code}] ${c.message}`)
					.join(' | ')
					.slice(0, 300)
			: undefined,
		body: {
			ok: result.ok,
			invoice: result.invoice,
			checks: result.checks,
			errorCount: errors.length,
			warningCount: result.checks.length - errors.length,
			documentType: result.documentType,
			customerFound: result.customerFound,
			buyerKey: result.buyerKey,
			recipient: result.recipient,
		},
	};
}

/**
 * Extract: the props are the printed lines in table order. Each resolved
 * `set` is one line (`gen::blank` = line absent, a mark = a multi-line block);
 * joined with `\n` they are the one page of the document.
 */
async function extract(
	fields: Record<string, unknown>,
	basis: Record<string, string>,
): Promise<Antwort> {
	const b = basiszustandFuer(basis);
	if (!b.regelwerk) {
		throw new Error(
			'pdf2invoice/extract: Sekundaerdatum „regelwerk" fehlt im Basiszustand des Falls',
		);
	}
	const zeilen: string[] = [];
	for (const [name, roh] of Object.entries(fields)) {
		const grund = offeneStelle(roh);
		if (grund) throw new FehlendesEingangsdatum(`${name}: ${grund}`);
		const wert = resolveDirective(roh);
		if (wert === undefined) continue;
		zeilen.push(Array.isArray(wert) ? wert.map(String).join('\n') : String(wert));
	}
	const pages = [zeilen.join('\n')];

	let rules;
	let documents;
	try {
		rules = compileRules(getPreset(b.regelwerk));
		documents = extractDocuments(pages, rules);
	} catch (e) {
		return defekt(e);
	}

	if (!documents.length) {
		const reason =
			`Kein Dokument erkannt in ${pages.length} Seite(n) mit Regelwerk „${b.regelwerk}" — ` +
			`keine Einheit traegt das Feld „${rules.pageSplit.skipWithout ?? '(keins)'}".`;
		return {
			accepted: false,
			status: 0,
			message: reason,
			body: {
				documentsFound: 0,
				document: null,
				fields: {},
				missing: [],
				missingRequired: [],
				warnings: [reason],
			},
		};
	}
	const doc = documents[0];
	const pflicht = missingRequired(doc, rules);
	return {
		accepted: pflicht.length === 0,
		status: 0,
		message: pflicht.length ? `Pflichtfelder fehlen: ${pflicht.join(', ')}` : undefined,
		body: {
			documentsFound: documents.length,
			document: doc.document,
			fields: doc.fields,
			missing: doc.missing,
			missingRequired: pflicht,
			warnings: doc.warnings,
		},
	};
}

export const pdf2invoice: Application = {
	name: 'pdf2invoice',

	async create(spec) {
		throw new Error(
			`pdf2invoice: kein Basiszustand per create („${spec.entity}") — Sekundaerdaten sind Klassen, siehe basiszustaende.ts`,
		);
	},

	async enter(pageObject, fields, basis) {
		if (pageObject === 'assemble') return assemble(fields, basis);
		if (pageObject === 'extract') return extract(fields, basis);
		throw new Error(
			`pdf2invoice: das Page-Object „${pageObject}" gibt es nicht — bekannt: ${SEITEN.join(', ')}`,
		);
	},

	async wirkungen({ pageObject, erwartet, antwort }) {
		return pruefeWirkungen({ pageObject, erwartet, antwort });
	},
};
