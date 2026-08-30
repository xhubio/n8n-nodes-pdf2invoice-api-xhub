/**
 * Rule set (DSL v0) for rule-based field extraction from document text.
 *
 * A rule set is data, not code: one JSON per document layout. It says where
 * a value sits (a label, a line pattern, a block between two markers), how to
 * read it (`transform`), and whether the document is unusable without it
 * (`required`). Contract: a rule that does not match yields `null` — never a
 * guess — and the field name lands in `missing[]`.
 *
 * Deliberately not in v0: column coordinates, multi-column layouts, OCR.
 */
import { DOCUMENT_TYPES, type DocumentType, isDocumentType } from './document-types';
import { TRANSFORM_NAMES, type TransformName } from './transforms-de';

export type Occurrence = 'first' | 'last';
export type FieldScope = 'line' | 'text';

export interface FieldRule {
	/** Regular expression; the value is the named group `v`, else group 1, else the whole match. */
	pattern?: string;
	/** Literal label; shorthand for `^\s*<label>\s*:?\s*(?<v>.+?)\s*$` on a single line. */
	anchor?: string;
	/** Extra RegExp flags, e.g. "i". */
	flags?: string;
	transform?: TransformName;
	required?: boolean;
	/** Which match wins when several lines match. Default: first. */
	occurrence?: Occurrence;
	/** `line` (default): the pattern is tested line by line. `text`: against the whole unit text (multiline). */
	scope?: FieldScope;
}

export interface BlockRule {
	/** Pattern of the line that opens the block (the line itself is not part of the block). */
	start: string;
	/** Pattern of the line that closes the block (exclusive). Optional when `maxLines` is set. */
	end?: string;
	/** Hard cap on block lines. Default 8. */
	maxLines?: number;
	flags?: string;
	/** Default `lines`. `address-de` returns a structured address. */
	transform?: 'address-de' | 'lines' | 'text';
	/** A block that is not found or stays empty lands in `missingRequired`. */
	required?: boolean;
}

export interface CollectAsRule {
	/** Description of the single collection item. */
	description: string;
	/** Name of the field that holds the stated net amount, e.g. `subtotal`. */
	amountField: string;
}

export interface ItemsRule {
	/** Line pattern with named groups: description, netAmount (required), quantity, unit, unitPrice, taxRate. */
	line: string;
	/** Lines matching any of these are never items (totals, headers). */
	exclude?: string[];
	flags?: string;
	/** When no line matches: one collection item over the stated amount. `null` disables. */
	collectAs?: CollectAsRule | null;
}

export interface NotesRule {
	/** Every line matching this pattern is appended to `notes`. */
	lines?: string;
	/** Alternatively: the lines between two markers. */
	between?: { start: string; end: string; maxLines?: number };
	flags?: string;
}

export interface PageSplitRule {
	/** `perPage` (default): every page is a document candidate. `separator`: split the joined text at the pattern. `none`: one document. */
	mode?: 'perPage' | 'separator' | 'none';
	/** For `separator`: a pattern that starts every document (tested at line starts). */
	pattern?: string;
	/** A unit without this field is not a document (attachment, terms page) and is skipped. */
	skipWithout?: string;
	flags?: string;
}

export interface DocumentTypeMatch {
	type: DocumentType;
	/** Line pattern; the unit is of `type` when any line matches. */
	pattern: string;
	flags?: string;
}

export interface DocumentTypeRule {
	/**
	 * Ordered: entries are tried in sequence over all lines, the first entry
	 * with a match wins — put specific labels (Teilrechnung) before generic
	 * ones (Rechnung). The legacy keys below are tried after `match`.
	 */
	match?: DocumentTypeMatch[];
	/** Legacy shorthand: a unit matching this (line-wise) is a credit note. */
	creditNote?: string;
	/** Legacy shorthand: a unit matching this is an invoice (wins over `creditNote`). */
	invoice?: string;
	default?: DocumentType;
	flags?: string;
}

export interface TaxLinesRule {
	/** Line pattern with named groups: taxRate and taxAmount (required), netAmount. */
	line: string;
	/** Lines matching any of these are never tax lines. */
	exclude?: string[];
	flags?: string;
}

export interface Rules {
	version: 1;
	locale?: 'de-DE';
	pageSplit?: PageSplitRule;
	documentType?: DocumentTypeRule;
	fields: Record<string, FieldRule>;
	blocks?: Record<string, BlockRule>;
	items?: ItemsRule;
	/** Printed VAT breakdown lines ("USt 19 % … 389,50 EUR") → `fields.taxBreakdown`. */
	taxLines?: TaxLinesRule;
	notes?: NotesRule;
}

export class RulesError extends Error {
	constructor(
		public readonly path: string,
		message: string,
	) {
		super(`Rules ${path}: ${message}`);
		this.name = 'RulesError';
	}
}

// ---------------------------------------------------------------------------
// Compiled form
// ---------------------------------------------------------------------------

export interface CompiledField {
	name: string;
	regex: RegExp;
	transform: TransformName;
	required: boolean;
	occurrence: Occurrence;
	scope: FieldScope;
}

export interface CompiledBlock {
	name: string;
	start: RegExp;
	end: RegExp | null;
	maxLines: number;
	transform: 'address-de' | 'lines' | 'text';
	required: boolean;
}

export interface CompiledItems {
	line: RegExp;
	exclude: RegExp[];
	collectAs: CollectAsRule | null;
}

export interface CompiledNotes {
	lines: RegExp | null;
	between: { start: RegExp; end: RegExp; maxLines: number } | null;
}

export interface CompiledDocumentTypeMatch {
	type: DocumentType;
	regex: RegExp;
}

export interface CompiledTaxLines {
	line: RegExp;
	exclude: RegExp[];
}

export interface CompiledRules {
	source: Rules;
	pageSplit: {
		mode: 'perPage' | 'separator' | 'none';
		pattern: RegExp | null;
		skipWithout: string | null;
	};
	documentType: {
		/** In priority order; the legacy `invoice`/`creditNote` patterns come last. */
		match: CompiledDocumentTypeMatch[];
		default: DocumentType;
	};
	fields: CompiledField[];
	blocks: CompiledBlock[];
	items: CompiledItems | null;
	taxLines: CompiledTaxLines | null;
	notes: CompiledNotes | null;
	/** Patterns that only compiled without the `u` flag (kept as information for the caller). */
	warnings: string[];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function isRecord(v: unknown): v is Record<string, unknown> {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Accepts a JSON string or an object; throws RulesError with the reason. */
export function parseRules(input: unknown): Rules {
	let raw: unknown = input;
	if (typeof input === 'string') {
		try {
			raw = JSON.parse(input);
		} catch (e) {
			throw new RulesError('(root)', `not valid JSON — ${(e as Error).message}`);
		}
	}
	if (!isRecord(raw)) throw new RulesError('(root)', 'must be a JSON object');
	if (raw.version !== 1) throw new RulesError('version', 'must be 1');
	if (!isRecord(raw.fields) || Object.keys(raw.fields).length === 0) {
		throw new RulesError('fields', 'must be a non-empty object of field rules');
	}
	return raw as unknown as Rules;
}

/**
 * Compile a pattern: with the `u` flag first (strict syntax); if that fails
 * for a pattern that is valid without it (e.g. "\-"), fall back and note it.
 */
function compile(
	path: string,
	pattern: string,
	flags: string | undefined,
	warnings: string[],
): RegExp {
	if (typeof pattern !== 'string' || pattern === '')
		throw new RulesError(path, 'pattern must be a non-empty string');
	const f = (flags ?? '').replace(/[gy]/g, '');
	try {
		return new RegExp(pattern, f.includes('u') ? f : `${f}u`);
	} catch (withU) {
		try {
			const re = new RegExp(pattern, f.replace('u', ''));
			warnings.push(`${path}: compiled without the u flag (${(withU as Error).message})`);
			return re;
		} catch (e) {
			throw new RulesError(
				path,
				`invalid regular expression /${pattern}/${f} — ${(e as Error).message}`,
			);
		}
	}
}

export function compileRules(rules: Rules): CompiledRules {
	const warnings: string[] = [];

	const ps = rules.pageSplit ?? {};
	const mode = ps.mode ?? 'perPage';
	if (!['perPage', 'separator', 'none'].includes(mode))
		throw new RulesError('pageSplit.mode', 'must be perPage, separator or none');
	if (mode === 'separator' && !ps.pattern)
		throw new RulesError('pageSplit.pattern', 'required for mode "separator"');
	const pageSplit = {
		mode,
		pattern: ps.pattern ? compile('pageSplit.pattern', ps.pattern, ps.flags, warnings) : null,
		skipWithout: ps.skipWithout ?? null,
	};
	if (pageSplit.skipWithout && !rules.fields[pageSplit.skipWithout]) {
		throw new RulesError(
			'pageSplit.skipWithout',
			`refers to unknown field "${pageSplit.skipWithout}"`,
		);
	}

	const dt = rules.documentType ?? {};
	const match: CompiledDocumentTypeMatch[] = [];
	if (dt.match !== undefined) {
		if (!Array.isArray(dt.match))
			throw new RulesError('documentType.match', 'must be an array of { type, pattern }');
		dt.match.forEach((m, i) => {
			const path = `documentType.match[${i}]`;
			if (!isRecord(m)) throw new RulesError(path, 'must be an object with type and pattern');
			if (!isDocumentType(m.type)) {
				throw new RulesError(
					`${path}.type`,
					`unknown document type "${String(m.type)}" (known: ${DOCUMENT_TYPES.join(', ')})`,
				);
			}
			const flags = typeof m.flags === 'string' ? m.flags : dt.flags;
			match.push({
				type: m.type,
				regex: compile(`${path}.pattern`, m.pattern as string, flags, warnings),
			});
		});
	}
	// legacy shorthands keep their order (invoice before creditNote), after `match`
	if (dt.invoice) {
		match.push({
			type: 'invoice',
			regex: compile('documentType.invoice', dt.invoice, dt.flags, warnings),
		});
	}
	if (dt.creditNote) {
		match.push({
			type: 'credit_note',
			regex: compile('documentType.creditNote', dt.creditNote, dt.flags, warnings),
		});
	}
	const dtDefault = dt.default ?? 'invoice';
	if (!isDocumentType(dtDefault)) {
		throw new RulesError('documentType.default', `must be one of ${DOCUMENT_TYPES.join(', ')}`);
	}
	const documentType = { match, default: dtDefault };

	const fields: CompiledField[] = Object.entries(rules.fields).map(([name, rule]) => {
		const path = `fields.${name}`;
		if (!isRecord(rule)) throw new RulesError(path, 'must be an object');
		const r = rule as FieldRule;
		const hasPattern = typeof r.pattern === 'string';
		const hasAnchor = typeof r.anchor === 'string';
		if (hasPattern === hasAnchor)
			throw new RulesError(path, 'needs exactly one of "pattern" or "anchor"');
		const transform = (r.transform ?? 'text') as TransformName;
		if (!TRANSFORM_NAMES.includes(transform)) {
			throw new RulesError(
				`${path}.transform`,
				`unknown transform "${transform}" (known: ${TRANSFORM_NAMES.join(', ')})`,
			);
		}
		const occurrence: Occurrence = r.occurrence ?? 'first';
		if (!['first', 'last'].includes(occurrence))
			throw new RulesError(`${path}.occurrence`, 'must be first or last');
		const scope: FieldScope = r.scope ?? 'line';
		if (!['line', 'text'].includes(scope))
			throw new RulesError(`${path}.scope`, 'must be line or text');
		const pattern = hasAnchor
			? `^\\s*${escapeRegex(r.anchor as string)}\\s*:?\\s*(?<v>.+?)\\s*$`
			: (r.pattern as string);
		const flags = scope === 'text' ? `${r.flags ?? ''}m` : r.flags;
		return {
			name,
			regex: compile(path, pattern, flags, warnings),
			transform,
			required: Boolean(r.required),
			occurrence,
			scope,
		};
	});

	const blocks: CompiledBlock[] = Object.entries(rules.blocks ?? {}).map(([name, rule]) => {
		const path = `blocks.${name}`;
		if (!isRecord(rule) || typeof rule.start !== 'string')
			throw new RulesError(path, 'needs a "start" pattern');
		if (!rule.end && !rule.maxLines) throw new RulesError(path, 'needs "end" or "maxLines"');
		const transform = rule.transform ?? 'lines';
		if (!['address-de', 'lines', 'text'].includes(transform))
			throw new RulesError(`${path}.transform`, 'must be address-de, lines or text');
		return {
			name,
			start: compile(`${path}.start`, rule.start, rule.flags, warnings),
			end: rule.end ? compile(`${path}.end`, rule.end, rule.flags, warnings) : null,
			maxLines: rule.maxLines ?? 8,
			transform,
			required: Boolean(rule.required),
		};
	});

	let items: CompiledItems | null = null;
	if (rules.items) {
		const it = rules.items;
		if (!isRecord(it) || typeof it.line !== 'string')
			throw new RulesError(
				'items.line',
				'required pattern with named groups description and netAmount',
			);
		if (!/\(\?<netAmount>/.test(it.line))
			throw new RulesError('items.line', 'must contain the named group (?<netAmount>…)');
		if (
			it.collectAs &&
			(!isRecord(it.collectAs) || !it.collectAs.description || !it.collectAs.amountField)
		) {
			throw new RulesError('items.collectAs', 'needs description and amountField');
		}
		if (it.collectAs && !rules.fields[it.collectAs.amountField]) {
			throw new RulesError(
				'items.collectAs.amountField',
				`refers to unknown field "${it.collectAs.amountField}"`,
			);
		}
		items = {
			line: compile('items.line', it.line, it.flags, warnings),
			exclude: (it.exclude ?? []).map((p, i) =>
				compile(`items.exclude[${i}]`, p, it.flags, warnings),
			),
			collectAs: it.collectAs ?? null,
		};
	}

	let taxLines: CompiledTaxLines | null = null;
	if (rules.taxLines) {
		const tl = rules.taxLines;
		if (!isRecord(tl) || typeof tl.line !== 'string')
			throw new RulesError(
				'taxLines.line',
				'required pattern with named groups taxRate and taxAmount',
			);
		for (const group of ['taxRate', 'taxAmount']) {
			if (!tl.line.includes(`(?<${group}>`))
				throw new RulesError('taxLines.line', `must contain the named group (?<${group}>…)`);
		}
		taxLines = {
			line: compile('taxLines.line', tl.line, tl.flags, warnings),
			exclude: (tl.exclude ?? []).map((p, i) =>
				compile(`taxLines.exclude[${i}]`, p, tl.flags, warnings),
			),
		};
	}

	let notes: CompiledNotes | null = null;
	if (rules.notes) {
		const n = rules.notes;
		if (!n.lines && !n.between) throw new RulesError('notes', 'needs "lines" or "between"');
		notes = {
			lines: n.lines ? compile('notes.lines', n.lines, n.flags, warnings) : null,
			between: n.between
				? {
						start: compile('notes.between.start', n.between.start, n.flags, warnings),
						end: compile('notes.between.end', n.between.end, n.flags, warnings),
						maxLines: n.between.maxLines ?? 6,
					}
				: null,
		};
	}

	return {
		source: rules,
		pageSplit,
		documentType,
		fields,
		blocks,
		items,
		taxLines,
		notes,
		warnings,
	};
}

/** Parse + compile in one step. */
export function loadRules(input: unknown): CompiledRules {
	return compileRules(parseRules(input));
}
