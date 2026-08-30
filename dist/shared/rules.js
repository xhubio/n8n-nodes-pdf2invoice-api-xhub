"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RulesError = void 0;
exports.parseRules = parseRules;
exports.compileRules = compileRules;
exports.loadRules = loadRules;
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
const transforms_de_1 = require("./transforms-de");
class RulesError extends Error {
    path;
    constructor(path, message) {
        super(`Rules ${path}: ${message}`);
        this.path = path;
        this.name = 'RulesError';
    }
}
exports.RulesError = RulesError;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function isRecord(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
}
/** Accepts a JSON string or an object; throws RulesError with the reason. */
function parseRules(input) {
    let raw = input;
    if (typeof input === 'string') {
        try {
            raw = JSON.parse(input);
        }
        catch (e) {
            throw new RulesError('(root)', `not valid JSON — ${e.message}`);
        }
    }
    if (!isRecord(raw))
        throw new RulesError('(root)', 'must be a JSON object');
    if (raw.version !== 1)
        throw new RulesError('version', 'must be 1');
    if (!isRecord(raw.fields) || Object.keys(raw.fields).length === 0) {
        throw new RulesError('fields', 'must be a non-empty object of field rules');
    }
    return raw;
}
/**
 * Compile a pattern: with the `u` flag first (strict syntax); if that fails
 * for a pattern that is valid without it (e.g. "\-"), fall back and note it.
 */
function compile(path, pattern, flags, warnings) {
    if (typeof pattern !== 'string' || pattern === '')
        throw new RulesError(path, 'pattern must be a non-empty string');
    const f = (flags ?? '').replace(/[gy]/g, '');
    try {
        return new RegExp(pattern, f.includes('u') ? f : `${f}u`);
    }
    catch (withU) {
        try {
            const re = new RegExp(pattern, f.replace('u', ''));
            warnings.push(`${path}: compiled without the u flag (${withU.message})`);
            return re;
        }
        catch (e) {
            throw new RulesError(path, `invalid regular expression /${pattern}/${f} — ${e.message}`);
        }
    }
}
function compileRules(rules) {
    const warnings = [];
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
        throw new RulesError('pageSplit.skipWithout', `refers to unknown field "${pageSplit.skipWithout}"`);
    }
    const dt = rules.documentType ?? {};
    const documentType = {
        creditNote: dt.creditNote
            ? compile('documentType.creditNote', dt.creditNote, dt.flags, warnings)
            : null,
        invoice: dt.invoice ? compile('documentType.invoice', dt.invoice, dt.flags, warnings) : null,
        default: dt.default ?? 'invoice',
    };
    if (!['invoice', 'credit_note'].includes(documentType.default)) {
        throw new RulesError('documentType.default', 'must be invoice or credit_note');
    }
    const fields = Object.entries(rules.fields).map(([name, rule]) => {
        const path = `fields.${name}`;
        if (!isRecord(rule))
            throw new RulesError(path, 'must be an object');
        const r = rule;
        const hasPattern = typeof r.pattern === 'string';
        const hasAnchor = typeof r.anchor === 'string';
        if (hasPattern === hasAnchor)
            throw new RulesError(path, 'needs exactly one of "pattern" or "anchor"');
        const transform = (r.transform ?? 'text');
        if (!transforms_de_1.TRANSFORM_NAMES.includes(transform)) {
            throw new RulesError(`${path}.transform`, `unknown transform "${transform}" (known: ${transforms_de_1.TRANSFORM_NAMES.join(', ')})`);
        }
        const occurrence = r.occurrence ?? 'first';
        if (!['first', 'last'].includes(occurrence))
            throw new RulesError(`${path}.occurrence`, 'must be first or last');
        const scope = r.scope ?? 'line';
        if (!['line', 'text'].includes(scope))
            throw new RulesError(`${path}.scope`, 'must be line or text');
        const pattern = hasAnchor
            ? `^\\s*${escapeRegex(r.anchor)}\\s*:?\\s*(?<v>.+?)\\s*$`
            : r.pattern;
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
    const blocks = Object.entries(rules.blocks ?? {}).map(([name, rule]) => {
        const path = `blocks.${name}`;
        if (!isRecord(rule) || typeof rule.start !== 'string')
            throw new RulesError(path, 'needs a "start" pattern');
        if (!rule.end && !rule.maxLines)
            throw new RulesError(path, 'needs "end" or "maxLines"');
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
    let items = null;
    if (rules.items) {
        const it = rules.items;
        if (!isRecord(it) || typeof it.line !== 'string')
            throw new RulesError('items.line', 'required pattern with named groups description and netAmount');
        if (!/\(\?<netAmount>/.test(it.line))
            throw new RulesError('items.line', 'must contain the named group (?<netAmount>…)');
        if (it.collectAs &&
            (!isRecord(it.collectAs) || !it.collectAs.description || !it.collectAs.amountField)) {
            throw new RulesError('items.collectAs', 'needs description and amountField');
        }
        if (it.collectAs && !rules.fields[it.collectAs.amountField]) {
            throw new RulesError('items.collectAs.amountField', `refers to unknown field "${it.collectAs.amountField}"`);
        }
        items = {
            line: compile('items.line', it.line, it.flags, warnings),
            exclude: (it.exclude ?? []).map((p, i) => compile(`items.exclude[${i}]`, p, it.flags, warnings)),
            collectAs: it.collectAs ?? null,
        };
    }
    let notes = null;
    if (rules.notes) {
        const n = rules.notes;
        if (!n.lines && !n.between)
            throw new RulesError('notes', 'needs "lines" or "between"');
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
    return { source: rules, pageSplit, documentType, fields, blocks, items, notes, warnings };
}
/** Parse + compile in one step. */
function loadRules(input) {
    return compileRules(parseRules(input));
}
//# sourceMappingURL=rules.js.map