import parity from './fixtures/hash-parity.json';
import { canonicalJson, payloadHash } from '../shared/hash';

describe('hash parity with invoice-api.xhub calculatePayloadHash', () => {
	for (const c of parity.cases) {
		it(c.name, () => {
			expect(payloadHash(c.payload)).toBe(c.hash);
			if ('canonical' in c && c.canonical) expect(canonicalJson(c.payload)).toBe(c.canonical);
		});
	}

	it('is independent of key order and drops undefined members', () => {
		expect(payloadHash({ a: 1, b: { c: [1, 2], d: undefined } })).toBe(
			payloadHash({ b: { c: [1, 2] }, a: 1 }),
		);
		expect(payloadHash({ a: [1, 2] })).not.toBe(payloadHash({ a: [2, 1] }));
		expect(payloadHash({ a: 1 })).toMatch(/^[a-f0-9]{64}$/);
	});
});
