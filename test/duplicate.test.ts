import { findDuplicate, parseJsonLines } from '../shared/duplicate';

const HASH = 'c14c49dd5766777517361d4cc564641d6fa45e78a7ba9f1d549be07833d91be8';
const LOG = [
	JSON.stringify({
		status: 'ok',
		payloadHash: HASH,
		invoiceNumber: 'RE-2026-0042',
		timestamp: '2026-08-29T10:00:00Z',
	}),
	'not json',
	JSON.stringify({ status: 'error', payloadHash: 'ffff' }),
	JSON.stringify({ status: 'ok', fingerprint: 'c14c49dd' }),
].join('\n');

describe('duplicate', () => {
	it('parses JSON lines and skips garbage', () => {
		expect(parseJsonLines(LOG)).toHaveLength(3);
	});

	it('finds an ok line with the same hash', () => {
		const r = findDuplicate(LOG, HASH);
		expect(r.duplicate).toBe(true);
		expect(r.previous?.invoiceNumber).toBe('RE-2026-0042');
		expect(r.entries).toBe(3);
	});

	it('matches older lines on the short fingerprint and ignores error lines', () => {
		expect(
			findDuplicate(LOG, 'c14c49dd00000000000000000000000000000000000000000000000000000000')
				.duplicate,
		).toBe(true);
		expect(findDuplicate(LOG, 'ffff').duplicate).toBe(false);
		expect(findDuplicate('', HASH)).toEqual({ duplicate: false, previous: null, entries: 0 });
	});

	it('honours custom field names and status values', () => {
		const log = JSON.stringify({ state: 'SENT', h: HASH });
		expect(
			findDuplicate(log, HASH, { hashField: 'h', statusField: 'state', okValues: ['sent'] })
				.duplicate,
		).toBe(true);
		expect(findDuplicate(log, HASH).duplicate).toBe(false);
	});
});
