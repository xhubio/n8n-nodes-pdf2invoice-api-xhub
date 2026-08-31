/**
 * The runner proves its own semantics with a fake application — before any
 * table exists: gruen, rot, luecke, uebersprungen, the 5xx rule, and the
 * `defekt`-tag gate. A probe that builds its expectation the same way as the
 * code under test measures nothing, so `istServerdefekt` and `bewerte` are
 * tested as exported rules, not re-implemented here.
 */
import {
	type Antwort,
	type Application,
	bewerte,
	berichtText,
	istServerdefekt,
	reports,
	runCase,
	runSuite,
	zusammenfassung,
} from './runner/laufer';
import { FehlendesEingangsdatum } from './runner/luecke';
import type { Suite, SuiteTest } from './runner/suite';

const fall = (
	name: string,
	result: 'angenommen' | 'abgelehnt',
	effect: string[] = [],
	extra: Partial<SuiteTest> = {},
): SuiteTest => ({
	name,
	tags: [],
	origin: { table: 'Fake', column: 6, tc: name },
	actions: [
		{ meta: { pagename: 'basestate' }, props: [{ verkaeufer: 'vollstaendig' }] },
		{
			meta: { pagename: 'fake' },
			props: [
				{ name: 'betrag', set: 'zahl::10' },
				{ name: 'absenden', click: true },
			],
		},
	],
	expectation: { api: { result, effect } },
	...extra,
});

/** A fake application: the answer per case name, plus which effects it counts as violated. */
function fake(
	antworten: Record<string, Antwort | (() => Antwort)>,
	verstoesse: Record<string, string[]> = {},
): Application & {
	gesehen: Array<{
		pageObject: string;
		fields: Record<string, unknown>;
		basis: Record<string, string>;
	}>;
} {
	const gesehen: Array<{
		pageObject: string;
		fields: Record<string, unknown>;
		basis: Record<string, string>;
	}> = [];
	let aktuell = '';
	return {
		name: 'fake',
		gesehen,
		async create() {
			throw new Error('fake kennt kein create');
		},
		async enter(pageObject, fields, basis) {
			gesehen.push({ pageObject, fields, basis });
			aktuell = String(fields.fall ?? '');
			const a = antworten[aktuell];
			if (!a) throw new Error(`fake: keine Antwort fuer „${aktuell}"`);
			return typeof a === 'function' ? a() : a;
		},
		async wirkungen({ erwartet }) {
			return (verstoesse[aktuell] ?? []).filter((v) => erwartet.some((e) => v.includes(e)));
		},
	};
}

const mitFall = (t: SuiteTest): SuiteTest => {
	t.actions[1].props.unshift({ name: 'fall', set: t.name });
	return t;
};

describe('laufer — die vier Ausgaenge', () => {
	const app = fake(
		{
			ok: { accepted: true, status: 0 },
			ok_mit_wirkung: { accepted: true, status: 0, body: { x: 1 } },
			falsch_angenommen: { accepted: true, status: 0 },
			falsch_abgelehnt: { accepted: false, status: 0, message: 'nein' },
			abgelehnt_400: { accepted: false, status: 400, message: 'Eingabe' },
			abgelehnt_500: { accepted: false, status: 500, message: 'Absturz' },
			abgelehnt_0: { accepted: false, status: 0, message: 'kein HTTP' },
			wirkung_verletzt: { accepted: true, status: 0 },
			luecke: () => {
				throw new FehlendesEingangsdatum('kein Feld fuer X');
			},
			defekt: () => {
				throw new TypeError('kaputt');
			},
		},
		{ wirkung_verletzt: ['„typ::invoice" trat NICHT ein (Typ ist credit_note)'] },
	);

	it('gruen: reaction matches, effects hold; the adapter sees fields and secondary classes', async () => {
		const t = mitFall(fall('ok', 'angenommen'));
		expect(await runCase(t, app)).toMatchObject({ test: 'ok', status: 'gruen', get: 'angenommen' });
		expect(app.gesehen.at(-1)).toEqual({
			pageObject: 'fake',
			fields: { fall: 'ok', betrag: 'zahl::10' },
			basis: { verkaeufer: 'vollstaendig' },
		});
		expect(
			await runCase(mitFall(fall('ok_mit_wirkung', 'angenommen', ['typ::invoice'])), app),
		).toMatchObject({
			status: 'gruen',
		});
	});

	it('rot: wrong reaction in both directions', async () => {
		expect(await runCase(mitFall(fall('falsch_angenommen', 'abgelehnt')), app)).toMatchObject({
			status: 'rot',
			expected: 'abgelehnt',
			get: 'angenommen',
		});
		expect(await runCase(mitFall(fall('falsch_abgelehnt', 'angenommen')), app)).toMatchObject({
			status: 'rot',
			expected: 'angenommen',
			get: 'abgelehnt',
			message: 'nein',
		});
	});

	it('rot: an expected rejection with 5xx is a defect, 4xx and status 0 are rejections', async () => {
		expect(await runCase(mitFall(fall('abgelehnt_400', 'abgelehnt')), app)).toMatchObject({
			status: 'gruen',
		});
		expect(await runCase(mitFall(fall('abgelehnt_0', 'abgelehnt')), app)).toMatchObject({
			status: 'gruen',
		});
		const f = await runCase(mitFall(fall('abgelehnt_500', 'abgelehnt')), app);
		expect(f).toMatchObject({
			status: 'rot',
			expected: 'abgelehnt mit 4xx',
			get: 'abgelehnt mit 500',
		});
		expect(f.message).toMatch(/kein Serverdefekt: Status 500 statt 4xx\. Absturz/);
		expect(istServerdefekt('abgelehnt', 'abgelehnt', 500)).toBe(true);
		expect(istServerdefekt('abgelehnt', 'abgelehnt', 0)).toBe(false);
		expect(istServerdefekt('angenommen', 'abgelehnt', 500)).toBe(false);
	});

	it('rot: a violated effect after a matching reaction', async () => {
		const f = await runCase(mitFall(fall('wirkung_verletzt', 'angenommen', ['typ::invoice'])), app);
		expect(f).toMatchObject({
			status: 'rot',
			expected: 'angenommen + 1 Wirkung(en)',
			get: 'angenommen',
		});
		expect(f.message).toMatch(/typ::invoice/);
	});

	it('luecke: FehlendesEingangsdatum is the only caught error — every other one reaches the caller', async () => {
		expect(await runCase(mitFall(fall('luecke', 'angenommen')), app)).toMatchObject({
			status: 'luecke',
			expected: 'angenommen',
			message: 'kein Feld fuer X',
		});
		await expect(runCase(mitFall(fall('defekt', 'angenommen')), app)).rejects.toThrow('kaputt');
	});

	it('luecke: an `offen:` cell in the suite — input or expectation — is decided before enter', async () => {
		const vorher = app.gesehen.length;
		const eingang = mitFall(fall('ok', 'angenommen'));
		eingang.actions[1].props[1].set = 'offen:kein Feld fuer Y';
		expect(await runCase(eingang, app)).toMatchObject({
			status: 'luecke',
			message: 'betrag: kein Feld fuer Y',
		});
		const erwartung = mitFall(fall('ok', 'angenommen', ['offen:SOLL offen — Frage']));
		expect(await runCase(erwartung, app)).toMatchObject({
			status: 'luecke',
			expected: 'angenommen',
			message: 'erwartung: SOLL offen — Frage',
		});
		// neither case reached the adapter
		expect(app.gesehen.length).toBe(vorher);
	});

	it('uebersprungen: a case without an expectation at this boundary; no subject = rot', async () => {
		const ohne = mitFall(fall('ok', 'angenommen'));
		ohne.expectation = {};
		expect(await runCase(ohne, app)).toMatchObject({ status: 'uebersprungen' });
		const kein = fall('ok', 'angenommen');
		kein.actions = kein.actions.slice(0, 1);
		expect(await runCase(kein, app)).toMatchObject({
			status: 'rot',
			message: 'kein Pruefling in den Aktionen',
		});
	});

	it('runSuite keeps the order, `only` filters, the report counts gruen · rot · luecke', async () => {
		const suite: Suite = {
			suiteName: 'Fake',
			origin: { table: 'Fake', file: 'fake.xlsx', tableDigest: 'x' },
			tests: [
				mitFall(fall('ok', 'angenommen')),
				mitFall(fall('falsch_abgelehnt', 'angenommen')),
				mitFall(fall('luecke', 'angenommen')),
			],
		};
		const findings = await runSuite({ suite, app });
		expect(findings.map((f) => f.status)).toEqual(['gruen', 'rot', 'luecke']);
		expect(zusammenfassung(findings)).toBe('1 gruen · 1 rot · 1 luecke');
		const text = berichtText('Fake', findings);
		expect(text).toMatch(/✓ ok/);
		expect(text).toMatch(/✗ falsch_abgelehnt .* — erwartet angenommen, bekommen abgelehnt/);
		expect(text).toMatch(/○ luecke[\s\S]*LUECKE: kein Feld fuer X/);
		expect((await runSuite({ suite, app, only: ['ok'] })).map((f) => f.test)).toEqual(['ok']);

		const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
		expect(reports('Fake', findings)).toBe(1);
		expect(
			reports(
				'Fake',
				findings.filter((f) => f.status !== 'rot'),
			),
		).toBe(0);
		write.mockRestore();
	});
});

describe('laufer — das defekt-Tag', () => {
	const gruen = { test: 't', status: 'gruen' as const };
	const rot = {
		test: 't',
		status: 'rot' as const,
		expected: 'angenommen',
		get: 'abgelehnt',
		message: 'm',
	};

	it('rot needs the tag, gruen must not carry it', () => {
		expect(bewerte(gruen, ['valid'])).toEqual({ ok: true });
		expect(bewerte(rot, ['negative']).ok).toBe(false);
		expect(bewerte(rot, ['negative']).grund).toBe('erwartet angenommen, bekommen abgelehnt — m');
		expect(bewerte(rot, ['negative', 'defekt']).ok).toBe(true);
		const repariert = bewerte(gruen, ['valid', 'defekt']);
		expect(repariert.ok).toBe(false);
		expect(repariert.grund).toMatch(/repariert, Tag entfernen/);
	});

	it('a gap or a skipped case never passes the gate', () => {
		expect(bewerte({ test: 't', status: 'luecke', message: 'g' }, ['luecke']).ok).toBe(false);
		expect(bewerte({ test: 't', status: 'uebersprungen' }, []).ok).toBe(false);
	});
});
