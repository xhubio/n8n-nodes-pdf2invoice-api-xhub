/**
 * The suite contract — 1:1 the shape `tools/playwright/common/suite.ts` of the
 * monorepo reads, so the same JSON can later drive the n8n boundary (stage 2).
 *
 * Deliberately free of any driver vocabulary: a suite says WHAT is entered
 * and WHAT must come out, never how. `Prop.set` carries the cell text of the
 * table, directives (`gen::blank`, `zahl::`, `marke::`) unresolved — the
 * runner resolves them, because only the runner knows the context.
 */
import { readFileSync } from 'node:fs';

export interface Prop {
	name?: string;
	set?: unknown;
	click?: true;
	expect?: string;
	[k: string]: unknown;
}

export interface Action {
	meta: { pagename: string; mode?: string };
	props: Prop[];
}

export interface Result {
	result: 'angenommen' | 'abgelehnt';
	source?: 'formular' | 'server';
	effect?: string[];
}

export interface SuiteTest {
	name: string;
	desc?: string;
	tags: string[];
	origin: { table: string; column: number; tc: string };
	actions: Action[];
	expectation: { ui?: Result; api?: Result };
}

export interface Suite {
	suiteName: string;
	/** `tableDigest`: SHA-256 over the canonical cell grid of the sheet — binds the suite to the table content. */
	origin: { table: string; file: string; tableDigest: string };
	tests: SuiteTest[];
}

/** An entity the base state has to create (unused in stage 1 — the in-process adapter needs no entities). */
export interface ToCreate {
	entity: string;
	data: Record<string, unknown>;
}

/** The three-part base state: data to create, session, starting page. */
export function basiszustand(test: SuiteTest): {
	create: ToCreate[];
	session?: string;
	page?: string;
} {
	const action = test.actions.find((a) => a.meta.pagename === 'basestate');
	const p = action?.props[0] ?? {};
	return {
		create: (p.create as ToCreate[] | undefined) ?? [],
		// `sitzung` is a FIELD NAME from the table, not an identifier — it stays German.
		session: (p.sitzung ?? p.session) as string | undefined,
		page: p.page as string | undefined,
	};
}

/**
 * The chosen secondary-data classes of a case: field name → class name.
 * `regelwerk: 'generic-invoice-de'`, `verkaeufer: 'ohne iban'` … The adapter
 * maps them to objects (`basiszustaende.ts`); the table only names them.
 */
export function sekundaerdaten(test: SuiteTest): Record<string, string> {
	const action = test.actions.find((a) => a.meta.pagename === 'basestate');
	const p = (action?.props[0] ?? {}) as Record<string, unknown>;
	const out: Record<string, string> = {};
	for (const [k, v] of Object.entries(p)) {
		if (k === 'session' || k === 'sitzung' || k === 'page' || k === 'create') continue;
		if (typeof v === 'string') out[k] = v;
	}
	return out;
}

/** The action that drives the subject under test — everything but the base state. */
export function subject(test: SuiteTest): Action | undefined {
	return test.actions.find((a) => a.meta.pagename !== 'basestate');
}

/** The values to enter, in table order, without clicks. */
export function inputFields(action: Action): Record<string, unknown> {
	const fields: Record<string, unknown> = {};
	for (const p of action.props) {
		if (p.name !== undefined && p.set !== undefined) fields[p.name] = p.set;
	}
	return fields;
}

/** The expectation at a boundary; when one side is missing, the other applies. */
export function expectationFor(test: SuiteTest, limit: 'ui' | 'api'): Result | undefined {
	return test.expectation[limit] ?? test.expectation[limit === 'ui' ? 'api' : 'ui'];
}

/** Does this case drive this boundary at all? */
export function drivesTo(test: SuiteTest, limit: 'ui' | 'api'): boolean {
	return expectationFor(test, limit) !== undefined;
}

export function loadSuite(filePath: string): Suite {
	return JSON.parse(readFileSync(filePath, 'utf8')) as Suite;
}
