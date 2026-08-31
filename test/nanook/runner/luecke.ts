/**
 * A gap is a result — neither a failure nor a success.
 *
 * Some equivalence classes have no payload today: the class stands in the
 * table, but the code under test cannot take it (`allowance per rate` — there
 * is no field for it). Striking the class deletes the finding; skipping the
 * case silently is the same thing in slow motion. So a gap has its own error
 * type and its own outcome in the runner: counted and named, never green and
 * never silent.
 *
 * A gap comes ONLY from an explicit cell value `offen:<reason>`.
 */
import type { SuiteTest } from './suite';

export class FehlendesEingangsdatum extends Error {
	override name = 'FehlendesEingangsdatum';
}

export const OFFEN = 'offen:';

/** The reason when a cell value marks an open class, else `undefined`. */
export function offeneStelle(value: unknown): string | undefined {
	if (typeof value !== 'string' || !value.startsWith(OFFEN)) return undefined;
	return value.slice(OFFEN.length).trim() || '(ohne Grund)';
}

/**
 * The open place of a case, if any — read from the suite, before anything runs.
 * jest uses it to `it.skip` the case with its reason, the runner to return
 * `luecke` without calling the adapter; the adapter guards the same cell once
 * more (`FehlendesEingangsdatum`) for whoever calls it directly.
 *
 * Two kinds of open place: an INPUT class without payload (decision table,
 * `offen:` in a value cell) and an open EXPECTATION (matrix, `offen:` as the
 * cell — the input is known, the verdict is not; reported as `erwartung`).
 */
export function offeneStelleImFall(test: SuiteTest): { feld: string; grund: string } | undefined {
	for (const action of test.actions) {
		for (const prop of action.props) {
			if (action.meta.pagename === 'basestate') {
				for (const [feld, wert] of Object.entries(prop)) {
					const grund = offeneStelle(wert);
					if (grund) return { feld, grund };
				}
				continue;
			}
			const grund = offeneStelle(prop.set);
			if (grund) return { feld: prop.name ?? '?', grund };
		}
	}
	for (const grenze of ['api', 'ui'] as const) {
		for (const effekt of test.expectation[grenze]?.effect ?? []) {
			const grund = offeneStelle(effekt);
			if (grund) return { feld: 'erwartung', grund };
		}
	}
	return undefined;
}
