import { execute } from '../nodes/Pdf2Invoice/actions/fingerprint.operation';
import parity from './fixtures/hash-parity.json';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

describe('fingerprint.operation', () => {
	it('returns the API-compatible payloadHash and a file name', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: { invoice: parity.cases[0].payload, format: 'zugferd', options: {} },
		});
		const [out] = await execute.call(fn, [createMockItem({ department: 'x' })]);
		expect(out.json.payloadHash).toBe(parity.cases[0].hash);
		expect(out.json.shortHash).toBe(parity.cases[0].hash.slice(0, 8));
		expect(out.json.fileName).toBe(
			`2026-07-14_RE-2026-0042_zugferd_${parity.cases[0].hash.slice(0, 8)}.pdf`,
		);
		expect(out.json.department).toBe('x');
	});

	it('derives the extension from the MIME type of the Generate response', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				invoice: parity.cases[0].payload,
				format: 'xrechnung',
				options: { mimeType: 'application/xml', includeInput: false },
			},
		});
		const [out] = await execute.call(fn, [createMockItem({ department: 'x' })]);
		expect(out.json.extension).toBe('xml');
		expect(out.json.department).toBeUndefined();
	});

	it('honours the extension override', async () => {
		const xml = createMockExecuteFunctions({
			nodeParameters: {
				invoice: parity.cases[0].payload,
				format: 'zugferd',
				options: { extension: 'xml', includeInput: false },
			},
		});
		const [asXml] = await execute.call(xml, [createMockItem()]);
		expect(asXml.json.extension).toBe('xml');
		expect(String(asXml.json.fileName)).toMatch(/_zugferd_[0-9a-f]{8}\.xml$/);

		const pdf = createMockExecuteFunctions({
			nodeParameters: {
				invoice: parity.cases[0].payload,
				format: 'xrechnung',
				options: { extension: 'pdf' },
			},
		});
		const [asPdf] = await execute.call(pdf, [createMockItem()]);
		expect(asPdf.json.extension).toBe('pdf');
	});

	it('emits a failure item for a non-object invoice with continueOnFail', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: { invoice: 'nope', format: 'zugferd', options: {} },
			continueOnFail: true,
		});
		const [failed] = await execute.call(fn, [createMockItem()]);
		expect(failed.json.success).toBe(false);
		expect(String(failed.json.error)).toMatch(/Invoice must be a JSON object/);
		expect(failed.pairedItem).toEqual({ item: 0 });
	});
});
