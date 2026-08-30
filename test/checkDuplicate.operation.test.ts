import { execute } from '../nodes/Pdf2Invoice/actions/checkDuplicate.operation';
import { createMockExecuteFunctions, createMockItem } from './helpers/mockExecuteFunctions';

const HASH = 'c14c49dd5766777517361d4cc564641d6fa45e78a7ba9f1d549be07833d91be8';
const LOG = `${JSON.stringify({ status: 'ok', payloadHash: HASH, execution: 71 })}\n`;

describe('checkDuplicate.operation', () => {
	it('reads the log from a binary property', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				payloadHash: HASH,
				logSource: 'binary',
				binaryPropertyName: 'log',
				options: {},
			},
			binaryBuffers: { log: Buffer.from(LOG) },
		});
		const item = createMockItem({ a: 1 }, { log: { data: '', mimeType: 'application/x-ndjson' } });
		const [out] = await execute.call(fn, [item]);
		expect(out.json).toMatchObject({ a: 1, duplicate: true, logFound: true, logEntries: 1 });
		expect((out.json.previous as { execution: number }).execution).toBe(71);
	});

	it('treats a missing binary as an empty log', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: {
				payloadHash: HASH,
				logSource: 'binary',
				binaryPropertyName: 'log',
				options: {},
			},
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		expect(out.json).toMatchObject({ duplicate: false, logFound: false, logEntries: 0 });
	});

	it('reads the log as text and validates the hash', async () => {
		const fn = createMockExecuteFunctions({
			nodeParameters: { payloadHash: HASH, logSource: 'text', log: LOG, options: {} },
		});
		const [out] = await execute.call(fn, [createMockItem()]);
		expect(out.json.duplicate).toBe(true);
		const bad = createMockExecuteFunctions({
			nodeParameters: { payloadHash: 'zzz', logSource: 'text', log: LOG, options: {} },
		});
		await expect(execute.call(bad, [createMockItem()])).rejects.toThrow(/hex string/);
	});
});
