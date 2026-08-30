import { RulesError, compileRules, loadRules, parseRules } from '../shared/rules';
import { PRESETS, PRESET_NAMES, getPreset } from '../shared/presets';

describe('rules', () => {
	it('every bundled preset compiles without warnings', () => {
		for (const name of PRESET_NAMES) {
			const compiled = compileRules(getPreset(name));
			expect(compiled.warnings).toEqual([]);
			expect(compiled.fields.length).toBeGreaterThan(3);
		}
		expect(Object.keys(PRESETS)).toEqual([
			'generic-invoice-de',
			'generic-credit-note-de',
			'generic-partial-invoice-de',
			'generic-correction-de',
		]);
	});

	it('accepts a JSON string and rejects the obvious mistakes by path', () => {
		expect(() => parseRules('not json')).toThrow(RulesError);
		expect(() => parseRules('{"version":2,"fields":{}}')).toThrow(/version/);
		expect(() => parseRules({ version: 1, fields: {} })).toThrow(/fields/);
		expect(() => loadRules({ version: 1, fields: { a: {} } })).toThrow(
			/fields\.a: needs exactly one/,
		);
		expect(() => loadRules({ version: 1, fields: { a: { pattern: '(' } } })).toThrow(
			/fields\.a: invalid regular expression/,
		);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x', transform: 'nope' } } }),
		).toThrow(/unknown transform/);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x' } }, pageSplit: { mode: 'separator' } }),
		).toThrow(/pageSplit\.pattern/);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x' } }, pageSplit: { skipWithout: 'b' } }),
		).toThrow(/unknown field "b"/);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x' } }, items: { line: 'no group' } }),
		).toThrow(/netAmount/);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x' } }, blocks: { b: { start: '^x' } } }),
		).toThrow(/"end" or "maxLines"/);
	});

	it('turns an anchor into a label pattern and keeps the u flag where possible', () => {
		const c = loadRules({
			version: 1,
			fields: { n: { anchor: 'Rechnung Nr.' }, d: { pattern: '\\-(?<v>\\d+)' } },
		});
		expect(c.fields[0].regex.test('Rechnung Nr.: 4711')).toBe(true);
		expect('Rechnung Nr.: 4711'.match(c.fields[0].regex)?.groups?.v).toBe('4711');
		expect(c.fields[0].regex.flags).toContain('u');
		// "\-" is not a valid escape under the u flag — compiled without it, and said so
		expect(c.fields[1].regex.flags).not.toContain('u');
		expect(c.warnings[0]).toMatch(/fields\.d: compiled without the u flag/);
	});

	it('compiles the required flag of blocks and rejects unknown presets by name', () => {
		const c = loadRules({
			version: 1,
			fields: { a: { anchor: 'x' } },
			blocks: { b: { start: '^x', maxLines: 2, required: true }, c: { start: '^y', end: '^z' } },
		});
		expect(c.blocks.map((b) => [b.name, b.required])).toEqual([
			['b', true],
			['c', false],
		]);
		expect(() => getPreset('nope')).toThrow(
			/Known presets: generic-invoice-de, generic-credit-note-de, generic-partial-invoice-de, generic-correction-de\./,
		);
	});

	it('resolves document types in match order, legacy keys last', () => {
		const c = loadRules({
			version: 1,
			fields: { a: { anchor: 'x' } },
			documentType: {
				match: [
					{ type: 'partial', pattern: '^Teilrechnung' },
					{ type: 'correction', pattern: '^Rechnungskorrektur', flags: 'i' },
				],
				invoice: '^Rechnung',
				creditNote: '^Gutschrift',
				default: 'partial',
			},
		});
		expect(c.documentType.match.map((m) => m.type)).toEqual([
			'partial',
			'correction',
			'invoice',
			'credit_note',
		]);
		expect(c.documentType.match[1].regex.flags).toContain('i');
		expect(c.documentType.default).toBe('partial');
		expect(() =>
			loadRules({
				version: 1,
				fields: { a: { anchor: 'x' } },
				documentType: { match: [{ type: 'storno', pattern: '^S' }] },
			}),
		).toThrow(/documentType\.match\[0\]\.type: unknown document type "storno"/);
		expect(() =>
			loadRules({
				version: 1,
				fields: { a: { anchor: 'x' } },
				documentType: { match: [{ type: 'invoice' }] },
			}),
		).toThrow(/documentType\.match\[0\]\.pattern/);
		expect(() =>
			loadRules({ version: 1, fields: { a: { anchor: 'x' } }, documentType: { default: 'nope' } }),
		).toThrow(/documentType\.default/);
	});

	it('validates the named groups of taxLines', () => {
		const ok = loadRules({
			version: 1,
			fields: { a: { anchor: 'x' } },
			taxLines: { line: '^USt (?<taxRate>\\d+) % (?<taxAmount>[\\d.,]+)', exclude: ['^Summe'] },
		});
		expect(ok.taxLines?.exclude).toHaveLength(1);
		expect(() =>
			loadRules({
				version: 1,
				fields: { a: { anchor: 'x' } },
				taxLines: { line: '(?<taxRate>\\d+)' },
			}),
		).toThrow(/taxLines\.line: must contain the named group \(\?<taxAmount>/);
	});
});
