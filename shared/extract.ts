/**
 * Rule-based extraction: pages of text + compiled rules → documents.
 *
 * No language model. Documents that come out of Word/Excel templates look
 * the same every time, so a handful of patterns read them reliably: same
 * text in, same result out, nothing to pay per document, no external
 * service. A rule that cannot find a field returns `null`. It never guesses.
 */
import type { DocumentType } from './document-types';
import type { CompiledField, CompiledRules } from './rules';
import { applyTransform, parseNumberDe, textValue } from './transforms-de';

export interface ExtractedItem {
	position: number;
	description: string;
	quantity: number;
	/** Unit code when the line pattern captured one — Assemble Invoice applies its default otherwise. */
	unit: string | null;
	unitPrice: number | null;
	netAmount: number | null;
	taxRate: number | null;
}

/** One printed VAT line — rate, net base (when printed) and tax — as on the document. */
export interface TaxBreakdownLine {
	taxRate: number;
	netAmount: number | null;
	taxAmount: number;
}

export interface ExtractedDocument {
	document: {
		/** 1-based index of the document within the input. */
		index: number;
		/** 1-based page range [from, to]. */
		pageRange: [number, number];
		type: DocumentType;
	};
	/** Field values by rule name; blocks and `items`/`notes` land here as well. */
	fields: Record<string, unknown>;
	/** Names of rules that did not match (required ones first). */
	missing: string[];
	warnings: string[];
}

export interface TextUnit {
	text: string;
	pageRange: [number, number];
}

const splitLines = (text: string): string[] =>
	String(text || '')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);

/** Split pages into document candidates according to `pageSplit`. */
export function splitUnits(pages: string[], rules: CompiledRules): TextUnit[] {
	const { mode, pattern } = rules.pageSplit;
	if (mode === 'none') {
		return pages.length ? [{ text: pages.join('\n\n'), pageRange: [1, pages.length] }] : [];
	}
	if (mode === 'perPage') {
		return pages.map((text, i) => ({ text, pageRange: [i + 1, i + 1] }));
	}
	// separator: walk the pages, start a new unit whenever a line matches the pattern
	const units: TextUnit[] = [];
	let current: { lines: string[]; from: number; to: number } | null = null;
	pages.forEach((page, pi) => {
		for (const line of String(page).split('\n')) {
			if (pattern && pattern.test(line.trim())) {
				if (current && current.lines.some((l) => l.trim())) {
					units.push({ text: current.lines.join('\n'), pageRange: [current.from, current.to] });
				}
				current = { lines: [line], from: pi + 1, to: pi + 1 };
			} else {
				if (!current) current = { lines: [], from: pi + 1, to: pi + 1 };
				current.lines.push(line);
				current.to = pi + 1;
			}
		}
	});
	if (current) {
		const c = current as { lines: string[]; from: number; to: number };
		if (c.lines.some((l) => l.trim()))
			units.push({ text: c.lines.join('\n'), pageRange: [c.from, c.to] });
	}
	return units;
}

function captured(m: RegExpMatchArray): string {
	return (m.groups?.v ?? m[1] ?? m[0]) as string;
}

function readField(field: CompiledField, text: string, lines: string[]): unknown {
	if (field.scope === 'text') {
		const re = new RegExp(field.regex.source, `${field.regex.flags.replace('g', '')}g`);
		const all = [...text.matchAll(re)];
		if (!all.length) return null;
		const m = field.occurrence === 'last' ? all[all.length - 1] : all[0];
		return applyTransform(field.transform, captured(m));
	}
	let hit: RegExpMatchArray | null = null;
	for (const line of lines) {
		const m = line.match(field.regex);
		if (!m) continue;
		hit = m;
		if (field.occurrence === 'first') break;
	}
	return hit ? applyTransform(field.transform, captured(hit)) : null;
}

function readBlock(
	lines: string[],
	start: RegExp,
	end: RegExp | null,
	maxLines: number,
): string[] | null {
	const iStart = lines.findIndex((l) => start.test(l));
	if (iStart < 0) return null;
	const out: string[] = [];
	for (const line of lines.slice(iStart + 1)) {
		if (end && end.test(line)) break;
		if (out.length >= maxLines) break;
		out.push(line);
	}
	return out;
}

function readItems(
	lines: string[],
	rules: CompiledRules,
	fields: Record<string, unknown>,
	breakdown: TaxBreakdownLine[],
): ExtractedItem[] {
	const it = rules.items;
	if (!it) return [];
	const items: ExtractedItem[] = [];
	for (const line of lines) {
		if (it.exclude.some((re) => re.test(line))) continue;
		const m = line.match(it.line);
		if (!m?.groups) continue;
		const g = m.groups;
		const quantity = g.quantity !== undefined ? parseNumberDe(g.quantity) : null;
		const netAmount = parseNumberDe(g.netAmount);
		if (netAmount === null) continue;
		items.push({
			position: items.length + 1,
			description: textValue(g.description)?.replace(/[,;:]$/, '') ?? `Item ${items.length + 1}`,
			// a printed negative quantity stays negative — the sign of a return line belongs to the quantity (BR-27)
			quantity: quantity ? quantity : 1,
			unit: textValue(g.unit) ?? null,
			unitPrice: g.unitPrice !== undefined ? parseNumberDe(g.unitPrice) : null,
			netAmount,
			taxRate: g.taxRate !== undefined ? parseNumberDe(g.taxRate) : null,
		});
	}
	if (!items.length && it.collectAs) {
		// a printed VAT breakdown with net bases → one collection item per rate (BR-S-08 wants lines per rate)
		const perRate = breakdown.filter((b) => b.netAmount !== null);
		if (perRate.length) {
			for (const b of perRate) {
				items.push({
					position: items.length + 1,
					description: `${it.collectAs.description} (${b.taxRate} %)`,
					quantity: 1,
					unit: null,
					unitPrice: null,
					netAmount: b.netAmount,
					taxRate: b.taxRate,
				});
			}
			return items;
		}
		const amount = fields[it.collectAs.amountField];
		if (typeof amount === 'number') {
			items.push({
				position: 1,
				description: it.collectAs.description,
				quantity: 1,
				unit: null,
				unitPrice: null,
				netAmount: amount,
				taxRate: null,
			});
		}
	}
	return items;
}

/** Printed VAT lines as they stand; merging per rate is Assemble's job. */
function readTaxLines(lines: string[], rules: CompiledRules): TaxBreakdownLine[] {
	const tl = rules.taxLines;
	if (!tl) return [];
	const out: TaxBreakdownLine[] = [];
	for (const line of lines) {
		if (tl.exclude.some((re) => re.test(line))) continue;
		const m = line.match(tl.line);
		if (!m?.groups) continue;
		const taxRate = parseNumberDe(m.groups.taxRate);
		const taxAmount = parseNumberDe(m.groups.taxAmount);
		if (taxRate === null || taxAmount === null) continue;
		out.push({
			taxRate,
			netAmount: m.groups.netAmount !== undefined ? parseNumberDe(m.groups.netAmount) : null,
			taxAmount,
		});
	}
	return out;
}

function readNotes(lines: string[], rules: CompiledRules): string | null {
	const n = rules.notes;
	if (!n) return null;
	if (n.lines) {
		const hits = lines.filter((l) => n.lines!.test(l));
		return hits.length ? hits.join('\n') : null;
	}
	if (n.between) {
		const block = readBlock(lines, n.between.start, n.between.end, n.between.maxLines);
		return block && block.length ? block.join('\n') : null;
	}
	return null;
}

/** Pattern priority: the first `match` entry with a matching line wins, whatever the line order. */
function detectType(lines: string[], rules: CompiledRules): DocumentType {
	for (const m of rules.documentType.match) {
		if (lines.some((l) => m.regex.test(l))) return m.type;
	}
	return rules.documentType.default;
}

/** Names of the fields and blocks marked `required`. */
function requiredNames(rules: CompiledRules): Set<string> {
	return new Set([...rules.fields, ...rules.blocks].filter((r) => r.required).map((r) => r.name));
}

/** Extract all documents from the given pages. Units without the `skipWithout` field are dropped. */
export function extractDocuments(pages: string[], rules: CompiledRules): ExtractedDocument[] {
	const units = splitUnits(pages, rules);
	const documents: ExtractedDocument[] = [];

	for (const unit of units) {
		const lines = splitLines(unit.text);
		if (!lines.length) continue;

		const fields: Record<string, unknown> = {};
		const missing: string[] = [];
		const warnings = [...rules.warnings];

		for (const field of rules.fields) {
			const value = readField(field, unit.text, lines);
			fields[field.name] = value;
			if (value === null || value === undefined) missing.push(field.name);
		}

		if (rules.pageSplit.skipWithout && fields[rules.pageSplit.skipWithout] == null) continue;

		for (const block of rules.blocks) {
			const raw = readBlock(lines, block.start, block.end, block.maxLines);
			if (raw === null || raw.length === 0) {
				fields[block.name] = null;
				missing.push(block.name);
				continue;
			}
			fields[block.name] = block.transform === 'lines' ? raw : applyTransform(block.transform, raw);
		}

		const breakdown = readTaxLines(lines, rules);
		if (rules.taxLines) fields.taxBreakdown = breakdown;

		const items = readItems(lines, rules, fields, breakdown);
		if (rules.items) {
			fields.items = items;
			if (!items.length)
				warnings.push('No line items matched items.line and no collectAs amount was available.');
		}
		// two or more printed rates, a row without net base and no line at that rate:
		// the tax summary cannot be built from it — say which row, do not derive net from tax
		if (breakdown.length >= 2) {
			breakdown.forEach((b, i) => {
				if (b.netAmount === null && !items.some((p) => p.taxRate === b.taxRate))
					missing.push(`taxBreakdown[${i}].netAmount`);
			});
		}
		const notes = readNotes(lines, rules);
		if (rules.notes) fields.notes = notes;

		const type = detectType(lines, rules);
		fields.documentType = type;

		// required fields and blocks first, then the rest — a reader sees what stops the document at once
		const required = requiredNames(rules);
		missing.sort((a, b) => Number(required.has(b)) - Number(required.has(a)));

		documents.push({
			document: { index: documents.length + 1, pageRange: unit.pageRange, type },
			fields,
			missing,
			warnings,
		});
	}

	return documents;
}

/** Names of required fields that are missing in a document. */
export function missingRequired(doc: ExtractedDocument, rules: CompiledRules): string[] {
	const required = requiredNames(rules);
	return doc.missing.filter((name) => required.has(name));
}
