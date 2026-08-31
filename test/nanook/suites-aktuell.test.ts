/**
 * The digest guard: a suite is bound to the cell grid of the sheet it was
 * built from. An edited cell without `pnpm nanook:suites` turns this red —
 * the committed JSON would otherwise silently drive stale cases.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { loadSuite } from './runner/suite';
import { tabellenDigest } from './runner/zellraster';

const ROOT = join(__dirname, '..', '..');
const SUITES = join(__dirname, 'suites');
const dateien = readdirSync(SUITES)
	.filter((f) => f.endsWith('.json'))
	.sort();

describe('nanook — Suites sind aktuell', () => {
	it('there is at least one suite', () => {
		expect(dateien.length).toBeGreaterThan(0);
	});

	it('the guard sees an edited cell: one marker changed → another digest', async () => {
		const suite = loadSuite(join(SUITES, dateien[0]));
		const wb = new ExcelJS.Workbook();
		await wb.xlsx.readFile(join(ROOT, suite.origin.file));
		const ws = wb.getWorksheet(suite.origin.table)!;
		// the first marker cell of the first case column (row 2 = Execute, F2 = 'T')
		const cell = ws.getRow(2).getCell(6);
		expect(cell.value).toBe('T');
		cell.value = 'F';
		const buffer = Buffer.from(await wb.xlsx.writeBuffer());
		expect(await tabellenDigest(buffer, suite.origin.table)).not.toBe(suite.origin.tableDigest);
	});

	for (const datei of dateien) {
		const suite = loadSuite(join(SUITES, datei));
		it(`${datei} entspricht ${suite.origin.file}#${suite.origin.table}`, async () => {
			const xlsx = join(ROOT, suite.origin.file);
			expect(existsSync(xlsx)).toBe(true);
			expect(suite.origin.tableDigest).toMatch(/^[0-9a-f]{64}$/);
			const digest = await tabellenDigest(xlsx, suite.origin.table);
			if (digest !== suite.origin.tableDigest) {
				throw new Error(
					`${datei} ist veraltet: die Tabelle ${suite.origin.file}#${suite.origin.table} hat sich geaendert ` +
						`(Digest ${digest.slice(0, 12)}… statt ${suite.origin.tableDigest.slice(0, 12)}…). pnpm nanook:suites`,
				);
			}
		});
	}
});
