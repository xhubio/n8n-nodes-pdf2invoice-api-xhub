import { coerceJson, failureItem, isRecord, requireObject } from '../shared/params';
import { createMockExecuteFunctions } from './helpers/mockExecuteFunctions';

describe('params', () => {
	it('coerceJson parses JSON-looking strings and leaves everything else alone', () => {
		expect(coerceJson({ a: 1 })).toEqual({ a: 1 });
		expect(coerceJson([1])).toEqual([1]);
		expect(coerceJson(42)).toBe(42);
		expect(coerceJson('')).toBeNull();
		expect(coerceJson('   ')).toBeNull();
		expect(coerceJson('{"a":1}')).toEqual({ a: 1 });
		expect(coerceJson(' [1, 2] ')).toEqual([1, 2]);
		// looks like JSON but is not → the original text, never a throw
		expect(coerceJson('{not json')).toBe('{not json');
		expect(coerceJson('plain text')).toBe('plain text');
	});

	it('requireObject accepts objects only and names the parameter', () => {
		const ctx = createMockExecuteFunctions();
		expect(requireObject(ctx, { a: 1 }, 'Seller', 0)).toEqual({ a: 1 });
		for (const bad of [null, undefined, 'x', 1, [1]]) {
			expect(() => requireObject(ctx, bad, 'Seller', 3)).toThrow(/Seller must be a JSON object\./);
		}
	});

	it('isRecord and failureItem', () => {
		expect(isRecord({})).toBe(true);
		expect(isRecord([])).toBe(false);
		expect(isRecord(null)).toBe(false);
		expect(isRecord('x')).toBe(false);
		expect(failureItem(new Error('boom'), 2, { ok: false })).toEqual({
			json: { success: false, error: 'boom', ok: false },
			pairedItem: { item: 2 },
		});
		expect(failureItem('not an error', 0).json.error).toBe('Unknown error');
	});
});
