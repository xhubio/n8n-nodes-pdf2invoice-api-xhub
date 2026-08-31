/**
 * The runner: base state → enter → reaction → effects → Finding.
 *
 * Ported from `tools/playwright/common/laufer-api.ts` (monorepo). What is kept
 * exactly: the four outcomes gruen / rot / luecke / uebersprungen, the rule
 * "an expected rejection with 5xx is a defect, not a rejection" (status 0 =
 * no HTTP statement, never a defect), effects only after the reaction judgement
 * matches, and the report. What is adapted: the runner is in-process, so
 * `enter` receives the chosen secondary-data classes as a third argument
 * instead of creating entities via `create` — the adapter maps them to objects.
 */
import { FehlendesEingangsdatum, offeneStelleImFall } from './luecke';
import {
	type Result,
	type Suite,
	type SuiteTest,
	type ToCreate,
	basiszustand,
	drivesTo,
	expectationFor,
	inputFields,
	sekundaerdaten,
	subject,
} from './suite';

export interface Antwort {
	accepted: boolean;
	/** 0 = no HTTP statement (in-process); 500 = the function under test threw. */
	status: number;
	message?: string;
	/** The raw result — only for `wirkungen`. The runner itself never reads it. */
	body?: unknown;
}

/** What the runner needs to know about the application under test. */
export interface Application {
	name: string;
	/** Creates an entity of the base state (unused by the in-process adapter). */
	create(spec: ToCreate): Promise<void>;
	/**
	 * Drives the input into the boundary.
	 * @param basis the chosen secondary-data classes (`verkaeufer: 'ohne iban'` …)
	 */
	enter(
		pageObject: string,
		fields: Record<string, unknown>,
		basis: Record<string, string>,
	): Promise<Antwort>;
	/**
	 * Checks the EFFECTS of a case. An effect the application does not know is
	 * a violation, never a silent pass.
	 * @returns violations in plain text; empty = all effects hold.
	 */
	wirkungen?(request: {
		pageObject: string;
		fields: Record<string, unknown>;
		erwartet: string[];
		antwort: Antwort;
	}): Promise<string[]>;
}

/**
 * Is an EXPECTED rejection in truth a defect of the code under test?
 * `status: 0` (no HTTP statement) deliberately does not count.
 */
export function istServerdefekt(
	erwartet: Result['result'] | undefined,
	bekommen: Result['result'],
	status: number,
): boolean {
	return erwartet === 'abgelehnt' && bekommen === 'abgelehnt' && status >= 500;
}

export interface Finding {
	test: string;
	desc?: string;
	/**
	 * `luecke` is deliberately NOT a kind of `uebersprungen`: skipped means "this
	 * case does not belong to this boundary", a gap means "it belongs here and
	 * has no input data" — a decision versus an open bill.
	 */
	status: 'gruen' | 'rot' | 'uebersprungen' | 'luecke';
	expected?: string;
	get?: string;
	message?: string;
}

/** Runs one case; only `FehlendesEingangsdatum` is caught — every other error reaches the caller. */
export async function runCase(test: SuiteTest, app: Application): Promise<Finding> {
	const finding = (f: Omit<Finding, 'test' | 'desc'>): Finding => ({
		test: test.name,
		desc: test.desc,
		...f,
	});

	if (!drivesTo(test, 'api')) return finding({ status: 'uebersprungen' });

	const expected = expectationFor(test, 'api') as Result;

	// A gap is decided from the suite, before anything runs — the same rule jest
	// uses for `it.skip`: an `offen:` cell in an input or in the expectation. An
	// open expectation has nothing to measure against; entering it would only
	// produce a verdict nobody asked for.
	const offen = offeneStelleImFall(test);
	if (offen) {
		return finding({
			status: 'luecke',
			expected: expected.result,
			message: `${offen.feld}: ${offen.grund}`,
		});
	}
	const basis = basiszustand(test);
	const target = subject(test);
	if (!target) return finding({ status: 'rot', message: 'kein Pruefling in den Aktionen' });

	try {
		// The base state is created, not checked: a failure here is not a red case
		// but an unreachable starting point — reported, never written into a result.
		for (const spec of basis.create) await app.create(spec);
	} catch (e) {
		return finding({
			status: 'rot',
			message: `Basiszustand nicht herstellbar: ${(e as Error).message}`,
		});
	}

	const fields = inputFields(target);
	let response: Antwort;
	try {
		response = await app.enter(target.meta.pagename, fields, sekundaerdaten(test));
	} catch (e) {
		if (!(e instanceof FehlendesEingangsdatum)) throw e;
		return finding({ status: 'luecke', expected: expected.result, message: e.message });
	}
	const get: Result['result'] = response.accepted ? 'angenommen' : 'abgelehnt';

	// A rejection with 5xx is not a rejection but a defect — 4xx says "your input",
	// 5xx says "my fault". Only checked where a rejection is expected; where the
	// table expects acceptance, a 5xx is red anyway because `accepted` is false.
	const serverdefekt = istServerdefekt(expected.result, get, response.status);

	// Effects only AFTER the reaction judgement — and only when it matches. A case
	// that already fails at the reaction has no effect to check; its violations
	// would be follow-up errors hiding the real cause.
	let verstoesse: string[] = [];
	if (
		!serverdefekt &&
		get === expected.result &&
		app.wirkungen &&
		(expected.effect ?? []).length > 0
	) {
		verstoesse = await app.wirkungen({
			pageObject: target.meta.pagename,
			fields,
			erwartet: expected.effect as string[],
			antwort: response,
		});
	}

	return finding({
		status: !serverdefekt && get === expected.result && verstoesse.length === 0 ? 'gruen' : 'rot',
		expected: serverdefekt
			? `${expected.result} mit 4xx`
			: verstoesse.length > 0
				? `${expected.result} + ${verstoesse.length} Wirkung(en)`
				: expected.result,
		get: serverdefekt ? `abgelehnt mit ${response.status}` : get,
		message: serverdefekt
			? `Ein Regelverstoss ist kein Serverdefekt: Status ${response.status} statt 4xx. ${response.message ?? ''}`.trim()
			: verstoesse.length > 0
				? verstoesse.join(' · ')
				: response.message,
	});
}

export async function runSuite(request: {
	suite: Suite;
	app: Application;
	only?: string[];
}): Promise<Finding[]> {
	const { suite, app, only } = request;
	const findings: Finding[] = [];
	for (const test of suite.tests) {
		if (only && !only.includes(test.name)) continue;
		findings.push(await runCase(test, app));
	}
	return findings;
}

/**
 * The gate verdict of one finding under the `defekt` rule: every red case must
 * carry the tag, every tagged case must be red (green → "repaired, drop the tag").
 * A gap never passes here — jest skips it with its reason before it gets here.
 */
export function bewerte(finding: Finding, tags: string[]): { ok: boolean; grund?: string } {
	const defekt = tags.includes('defekt');
	switch (finding.status) {
		case 'gruen':
			return defekt
				? {
						ok: false,
						grund: `${finding.test} traegt den Tag „defekt", ist aber gruen — repariert, Tag entfernen`,
					}
				: { ok: true };
		case 'rot':
			return defekt
				? { ok: true, grund: 'bekannter Defekt (Tag defekt) — bleibt rot, bis er repariert ist' }
				: {
						ok: false,
						grund:
							`erwartet ${finding.expected ?? '?'}, bekommen ${finding.get ?? '?'}` +
							(finding.message ? ` — ${finding.message}` : ''),
					};
		case 'luecke':
			return { ok: false, grund: `LUECKE: ${finding.message ?? '(ohne Grund)'}` };
		case 'uebersprungen':
			return { ok: false, grund: 'kein Fall fuer diese Grenze (keine api-Erwartung)' };
	}
}

/** `N gruen · M rot · K luecke[ · J uebersprungen]` */
export function zusammenfassung(findings: Finding[]): string {
	const n = (s: Finding['status']) => findings.filter((f) => f.status === s).length;
	const skipped = n('uebersprungen');
	return (
		`${n('gruen')} gruen · ${n('rot')} rot · ${n('luecke')} luecke` +
		(skipped ? ` · ${skipped} uebersprungen` : '')
	);
}

export function berichtText(suiteName: string, findings: Finding[]): string {
	const width = Math.max(9, ...findings.map((f) => f.test.length));
	const lines: string[] = [`\n${suiteName} — Bibliotheksgrenze (in-process)\n`];
	for (const b of findings) {
		const char =
			b.status === 'gruen' ? '✓' : b.status === 'rot' ? '✗' : b.status === 'luecke' ? '○' : '·';
		let row = `  ${char} ${b.test.padEnd(width)} ${b.desc ?? ''}`;
		if (b.status === 'rot' && b.expected) row += ` — erwartet ${b.expected}, bekommen ${b.get}`;
		lines.push(row);
		// the message only where it explains something: a red case …
		if (b.status === 'rot' && b.message) lines.push(`      ${b.message.slice(0, 200)}`);
		// … and a gap, where the message IS the result: it names what is missing
		if (b.status === 'luecke' && b.message) lines.push(`      LUECKE: ${b.message.slice(0, 200)}`);
	}
	lines.push(`\n  ${zusammenfassung(findings)}\n`);
	return `${lines.join('\n')}\n`;
}

/** Prints the findings and returns the process exit code (1 when anything is red). */
export function reports(suiteName: string, findings: Finding[]): number {
	process.stdout.write(berichtText(suiteName, findings));
	return findings.some((b) => b.status === 'rot') ? 1 : 0;
}

export type { SuiteTest };
