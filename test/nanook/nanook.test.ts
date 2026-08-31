/**
 * Every committed suite under test/nanook/suites, one `it` per case.
 *
 *   gruen              → passes
 *   rot                → fails — unless the case carries the tag `defekt` (a known defect stays red
 *                        in the report and passes the gate; green with the tag fails: "repariert")
 *   luecke (`offen:`)  → `it.skip` with the reason, never green, never silent
 *
 * The suite runs once per file (in-process, milliseconds); the report with
 * N gruen · M rot · K luecke is printed after the cases.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pdf2invoice } from './runner/anwendung';
import { type Finding, berichtText, bewerte, runSuite } from './runner/laufer';
import { offeneStelleImFall } from './runner/luecke';
import { loadSuite } from './runner/suite';

const SUITES = join(__dirname, 'suites');
const dateien = readdirSync(SUITES)
	.filter((f) => f.endsWith('.json'))
	.sort();
if (!dateien.length)
	throw new Error(`keine Suites unter ${SUITES} — pnpm nanook:tables && pnpm nanook:suites`);

for (const datei of dateien) {
	const suite = loadSuite(join(SUITES, datei));

	describe(`nanook ${suite.suiteName} (${datei})`, () => {
		const befunde = new Map<string, Finding>();

		beforeAll(async () => {
			for (const b of await runSuite({ suite, app: pdf2invoice })) befunde.set(b.test, b);
		});

		afterAll(() => {
			process.stdout.write(berichtText(suite.suiteName, [...befunde.values()]));
		});

		for (const fall of suite.tests) {
			const offen = offeneStelleImFall(fall);
			if (offen) {
				it.skip(`${fall.name} — LUECKE: ${offen.grund}`, () => undefined);
				continue;
			}
			const titel = `${fall.name}${fall.desc ? ` — ${fall.desc}` : ''}${fall.tags.includes('defekt') ? ' [defekt]' : ''}`;
			it(titel, () => {
				const befund = befunde.get(fall.name);
				if (!befund) throw new Error(`kein Befund fuer ${fall.name}`);
				const urteil = bewerte(befund, fall.tags);
				if (!urteil.ok) throw new Error(urteil.grund);
			});
		}
	});
}
