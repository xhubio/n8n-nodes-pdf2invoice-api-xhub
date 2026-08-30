import { CHECK, Checks } from '../shared/checks';

describe('checks', () => {
	it('is ok with warnings only, not ok with an error, and keeps the order of reporting', () => {
		const c = new Checks();
		expect(c.ok).toBe(true);
		c.warning(CHECK.DEFAULT_APPLIED, 'defaulted', 'dueDate');
		expect(c.ok).toBe(true);
		c.error(CHECK.MISSING_FIELD, 'missing');
		expect(c.ok).toBe(false);
		expect(c.list).toEqual([
			{
				code: 'PDF2INV_DEFAULT_APPLIED',
				severity: 'warning',
				message: 'defaulted',
				field: 'dueDate',
			},
			{ code: 'PDF2INV_MISSING_FIELD', severity: 'error', message: 'missing' },
		]);
	});

	it('every code carries the PDF2INV_ prefix and is unique', () => {
		const codes = Object.values(CHECK);
		expect(codes).toHaveLength(10);
		expect(codes.every((code) => code.startsWith('PDF2INV_'))).toBe(true);
		expect(new Set(codes).size).toBe(codes.length);
	});
});
