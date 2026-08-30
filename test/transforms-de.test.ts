import {
	addressFromLines,
	idValue,
	normalizeIban,
	normalizeVatId,
	parseDateDe,
	parseNumberDe,
} from '../shared/transforms-de';

describe('transforms-de', () => {
	it('parses German and English number formats', () => {
		expect(parseNumberDe('1.500,00')).toBe(1500);
		expect(parseNumberDe('1,500.00')).toBe(1500);
		expect(parseNumberDe('-1.991,11')).toBe(-1991.11);
		expect(parseNumberDe('12,5')).toBe(12.5);
		expect(parseNumberDe('19')).toBe(19);
		expect(parseNumberDe('2 130,49')).toBe(2130.49);
		expect(parseNumberDe('abc')).toBeNull();
		expect(parseNumberDe('')).toBeNull();
		expect(parseNumberDe(null)).toBeNull();
	});

	it('parses dates in both German spellings and ISO', () => {
		expect(parseDateDe('14. Juli 2026')).toBe('2026-07-14');
		expect(parseDateDe('14.Juli 2026')).toBe('2026-07-14');
		expect(parseDateDe('14.07.2026')).toBe('2026-07-14');
		expect(parseDateDe('2026-07-14')).toBe('2026-07-14');
		expect(parseDateDe('3. März 2026')).toBe('2026-03-03');
		expect(parseDateDe('kein Datum')).toBeNull();
	});

	it('strips whitespace from identifiers the text layer split', () => {
		expect(idValue('RE- 2026 -0042')).toBe('RE-2026-0042');
		expect(normalizeVatId('DE 123 456 788')).toBe('DE123456788');
		expect(normalizeVatId('nope')).toBeNull();
		expect(normalizeIban('DE02 1203 0000 0000 2020 51')).toBe('DE02120300000000202051');
		expect(normalizeIban('DE02')).toBeNull();
	});

	it('reads an address block', () => {
		expect(
			addressFromLines([
				'Beispiel Kunde AG',
				'Beispielweg 5',
				'54321 Beispielstadt',
				'Deutschland',
			]),
		).toEqual({
			name: 'Beispiel Kunde AG',
			street: 'Beispielweg 5',
			postalCode: '54321',
			city: 'Beispielstadt',
			countryCode: 'DE',
		});
		expect(
			addressFromLines(['Firma', 'Postfach 12', 'Gebäude B', 'D-12345 Ort', 'AT']).street,
		).toBe('Postfach 12, Gebäude B');
		expect(addressFromLines([]).name).toBeNull();
	});
});
