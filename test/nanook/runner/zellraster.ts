/**
 * The canonical cell grid of a sheet and its digest.
 *
 * The digest binds a generated suite to the CONTENT of its table: the xlsx
 * bytes change with every write (zip timestamps), the grid does not. Both the
 * builder (`build/suites.mts`) and the jest guard (`suites-aktuell.test.ts`)
 * read through this one function — same reader, same text, same hash.
 */
import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';

export type Raster = string[][];

/** One cell as text: formulas as `=FORMULA`, strings trimmed, empty → ''. */
export function zellText(value: ExcelJS.CellValue): string {
	if (value === null || value === undefined) return '';
	if (value instanceof Date) return value.toISOString();
	if (typeof value === 'object') {
		const v = value as unknown as Record<string, unknown>;
		if (typeof v.formula === 'string' && v.formula) return `=${v.formula}`;
		if (typeof v.sharedFormula === 'string') return `=shared:${v.sharedFormula}`;
		if (Array.isArray(v.richText)) {
			return (v.richText as Array<{ text: string }>)
				.map((t) => t.text)
				.join('')
				.trim();
		}
		if (v.text !== undefined) return String(v.text).trim();
		if (v.error !== undefined) return String(v.error);
		if (v.result !== undefined) return String(v.result);
		return JSON.stringify(v);
	}
	return typeof value === 'string' ? value.trim() : String(value);
}

async function mappe(quelle: string | Buffer): Promise<ExcelJS.Workbook> {
	const wb = new ExcelJS.Workbook();
	if (typeof quelle === 'string') await wb.xlsx.readFile(quelle);
	else await wb.xlsx.load(quelle as unknown as ExcelJS.Buffer);
	return wb;
}

function rasterVon(ws: ExcelJS.Worksheet): Raster {
	const zeilen: Raster = [];
	for (let r = 1; r <= ws.rowCount; r++) {
		const row = ws.getRow(r);
		const zellen: string[] = [];
		for (let c = 1; c <= ws.columnCount; c++) zellen.push(zellText(row.getCell(c).value));
		while (zellen.length && zellen[zellen.length - 1] === '') zellen.pop();
		zeilen.push(zellen);
	}
	while (zeilen.length && zeilen[zeilen.length - 1].length === 0) zeilen.pop();
	return zeilen;
}

/** All sheets of a workbook with their grids, in workbook order. */
export async function leseMappe(
	quelle: string | Buffer,
): Promise<Array<{ blatt: string; raster: Raster }>> {
	const wb = await mappe(quelle);
	return wb.worksheets.map((ws) => ({ blatt: ws.name, raster: rasterVon(ws) }));
}

export async function leseRaster(quelle: string | Buffer, blatt: string): Promise<Raster> {
	const wb = await mappe(quelle);
	const ws = wb.getWorksheet(blatt);
	if (!ws) {
		throw new Error(
			`Blatt „${blatt}" gibt es nicht — vorhanden: ${wb.worksheets.map((w) => w.name).join(', ')}`,
		);
	}
	return rasterVon(ws);
}

/** SHA-256 (hex) over rows joined by `\n`, cells by `\t`. */
export function rasterDigest(raster: Raster): string {
	const text = raster.map((zeile) => zeile.join('\t')).join('\n');
	return createHash('sha256').update(text, 'utf8').digest('hex');
}

export async function tabellenDigest(quelle: string | Buffer, blatt: string): Promise<string> {
	return rasterDigest(await leseRaster(quelle, blatt));
}
