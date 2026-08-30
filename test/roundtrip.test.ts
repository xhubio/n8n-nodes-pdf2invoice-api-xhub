/**
 * Round trip: text → normalize → extract → assemble → fingerprint → duplicate.
 * The whole chain a workflow runs, without n8n.
 */
import { assembleInvoice } from '../shared/assemble';
import { findDuplicate } from '../shared/duplicate';
import { extractDocuments } from '../shared/extract';
import { buildFileName } from '../shared/filename';
import { payloadHash } from '../shared/hash';
import { normalizeText } from '../shared/normalize';
import { getPreset } from '../shared/presets';
import { compileRules } from '../shared/rules';
import {
	ATTACHMENT_PAGE,
	CUSTOMERS,
	INVOICE_TEXT,
	INVOICE_TEXT_VARIANT,
	SELLER,
} from './fixtures/texts';

describe('round trip', () => {
	it('turns three raw pages into two invoices, stable hashes and a duplicate hit', () => {
		// pdf.js-like raw text: trailing spaces, hyphenation, extra blank lines
		const raw = [
			INVOICE_TEXT.replace('Beratung Juli 2026', 'Bera-\ntung Juli 2026') + '   \n\n\n',
			ATTACHMENT_PAGE,
			INVOICE_TEXT_VARIANT,
		];
		const normalized = normalizeText(raw);
		expect(normalized.stats.isLikelyScanned).toBe(false);

		const docs = extractDocuments(normalized.text, compileRules(getPreset('generic-invoice-de')));
		expect(docs).toHaveLength(2);

		const results = docs.map((d) =>
			assembleInvoice({ fields: d.fields, seller: SELLER, customers: CUSTOMERS }),
		);
		expect(results.every((r) => r.ok)).toBe(true);
		expect(results.map((r) => r.invoice.invoiceNumber)).toEqual(['RE-2026-0042', 'RE-2026-0043']);
		expect((results[0].invoice.items as Array<{ description: string }>)[0].description).toBe(
			'Beratung Juli 2026',
		);

		const hashes = results.map((r) => payloadHash(r.invoice));
		expect(hashes[0]).not.toBe(hashes[1]);
		// same text again → same hash
		const again = assembleInvoice({
			fields: extractDocuments([INVOICE_TEXT], compileRules(getPreset('generic-invoice-de')))[0]
				.fields,
			seller: SELLER,
			customers: CUSTOMERS,
		});
		expect(payloadHash(again.invoice)).toBe(hashes[0]);

		const fileName = buildFileName({
			issueDate: '2026-07-14',
			invoiceNumber: 'RE-2026-0042',
			format: 'zugferd',
			hash: hashes[0],
		});
		expect(fileName).toBe(`2026-07-14_RE-2026-0042_zugferd_${hashes[0].slice(0, 8)}.pdf`);

		const log = `${JSON.stringify({ status: 'ok', payloadHash: hashes[0], fileName })}\n`;
		expect(findDuplicate(log, hashes[0]).duplicate).toBe(true);
		expect(findDuplicate(log, hashes[1]).duplicate).toBe(false);
	});
});
