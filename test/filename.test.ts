import { buildFileName, extensionFor, safeName } from '../shared/filename';

describe('filename', () => {
	it('sanitises names', () => {
		expect(safeName('RE/2026 Ärger & Co.')).toBe('RE-2026-Arger-Co.');
		expect(safeName('')).toBe('unnamed');
		expect(safeName('x'.repeat(100)).length).toBe(60);
	});

	it('derives the extension from format or MIME type', () => {
		expect(extensionFor('zugferd')).toBe('pdf');
		expect(extensionFor('facturx')).toBe('pdf');
		expect(extensionFor('xrechnung')).toBe('xml');
		expect(extensionFor('zugferd', 'application/xml')).toBe('xml');
	});

	it('builds the documented file name', () => {
		expect(
			buildFileName({
				issueDate: '2026-07-14',
				invoiceNumber: 'RE-2026-0042',
				format: 'zugferd',
				hash: '02448127abcdef',
			}),
		).toBe('2026-07-14_RE-2026-0042_zugferd_02448127.pdf');
		expect(
			buildFileName({
				issueDate: null,
				invoiceNumber: null,
				format: 'xrechnung',
				hash: 'abcdef1234',
				shortLength: 4,
			}),
		).toBe('undated_unnamed_xrechnung_abcd.xml');
	});
});
