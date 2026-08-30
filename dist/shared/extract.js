"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.splitUnits = splitUnits;
exports.extractDocuments = extractDocuments;
exports.missingRequired = missingRequired;
const transforms_de_1 = require("./transforms-de");
const splitLines = (text) => String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
/** Split pages into document candidates according to `pageSplit`. */
function splitUnits(pages, rules) {
    const { mode, pattern } = rules.pageSplit;
    if (mode === 'none') {
        return pages.length ? [{ text: pages.join('\n\n'), pageRange: [1, pages.length] }] : [];
    }
    if (mode === 'perPage') {
        return pages.map((text, i) => ({ text, pageRange: [i + 1, i + 1] }));
    }
    // separator: walk the pages, start a new unit whenever a line matches the pattern
    const units = [];
    let current = null;
    pages.forEach((page, pi) => {
        for (const line of String(page).split('\n')) {
            if (pattern && pattern.test(line.trim())) {
                if (current && current.lines.some((l) => l.trim())) {
                    units.push({ text: current.lines.join('\n'), pageRange: [current.from, current.to] });
                }
                current = { lines: [line], from: pi + 1, to: pi + 1 };
            }
            else {
                if (!current)
                    current = { lines: [], from: pi + 1, to: pi + 1 };
                current.lines.push(line);
                current.to = pi + 1;
            }
        }
    });
    if (current) {
        const c = current;
        if (c.lines.some((l) => l.trim()))
            units.push({ text: c.lines.join('\n'), pageRange: [c.from, c.to] });
    }
    return units;
}
function captured(m) {
    return (m.groups?.v ?? m[1] ?? m[0]);
}
function readField(field, text, lines) {
    if (field.scope === 'text') {
        const re = new RegExp(field.regex.source, `${field.regex.flags.replace('g', '')}g`);
        const all = [...text.matchAll(re)];
        if (!all.length)
            return null;
        const m = field.occurrence === 'last' ? all[all.length - 1] : all[0];
        return (0, transforms_de_1.applyTransform)(field.transform, captured(m));
    }
    let hit = null;
    for (const line of lines) {
        const m = line.match(field.regex);
        if (!m)
            continue;
        hit = m;
        if (field.occurrence === 'first')
            break;
    }
    return hit ? (0, transforms_de_1.applyTransform)(field.transform, captured(hit)) : null;
}
function readBlock(lines, start, end, maxLines) {
    const iStart = lines.findIndex((l) => start.test(l));
    if (iStart < 0)
        return null;
    const out = [];
    for (const line of lines.slice(iStart + 1)) {
        if (end && end.test(line))
            break;
        if (out.length >= maxLines)
            break;
        out.push(line);
    }
    return out;
}
function readItems(lines, rules, fields, breakdown) {
    const it = rules.items;
    if (!it)
        return [];
    const items = [];
    for (const line of lines) {
        if (it.exclude.some((re) => re.test(line)))
            continue;
        const m = line.match(it.line);
        if (!m?.groups)
            continue;
        const g = m.groups;
        const quantity = g.quantity !== undefined ? (0, transforms_de_1.parseNumberDe)(g.quantity) : null;
        const netAmount = (0, transforms_de_1.parseNumberDe)(g.netAmount);
        if (netAmount === null)
            continue;
        items.push({
            position: items.length + 1,
            description: (0, transforms_de_1.textValue)(g.description)?.replace(/[,;:]$/, '') ?? `Item ${items.length + 1}`,
            // a printed negative quantity stays negative — the sign of a return line belongs to the quantity (BR-27)
            quantity: quantity ? quantity : 1,
            unit: (0, transforms_de_1.textValue)(g.unit) ?? null,
            unitPrice: g.unitPrice !== undefined ? (0, transforms_de_1.parseNumberDe)(g.unitPrice) : null,
            netAmount,
            taxRate: g.taxRate !== undefined ? (0, transforms_de_1.parseNumberDe)(g.taxRate) : null,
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
function readTaxLines(lines, rules) {
    const tl = rules.taxLines;
    if (!tl)
        return [];
    const out = [];
    for (const line of lines) {
        if (tl.exclude.some((re) => re.test(line)))
            continue;
        const m = line.match(tl.line);
        if (!m?.groups)
            continue;
        const taxRate = (0, transforms_de_1.parseNumberDe)(m.groups.taxRate);
        const taxAmount = (0, transforms_de_1.parseNumberDe)(m.groups.taxAmount);
        if (taxRate === null || taxAmount === null)
            continue;
        out.push({
            taxRate,
            netAmount: m.groups.netAmount !== undefined ? (0, transforms_de_1.parseNumberDe)(m.groups.netAmount) : null,
            taxAmount,
        });
    }
    return out;
}
function readNotes(lines, rules) {
    const n = rules.notes;
    if (!n)
        return null;
    if (n.lines) {
        const hits = lines.filter((l) => n.lines.test(l));
        return hits.length ? hits.join('\n') : null;
    }
    if (n.between) {
        const block = readBlock(lines, n.between.start, n.between.end, n.between.maxLines);
        return block && block.length ? block.join('\n') : null;
    }
    return null;
}
/** Pattern priority: the first `match` entry with a matching line wins, whatever the line order. */
function detectType(lines, rules) {
    for (const m of rules.documentType.match) {
        if (lines.some((l) => m.regex.test(l)))
            return m.type;
    }
    return rules.documentType.default;
}
/** Names of the fields and blocks marked `required`. */
function requiredNames(rules) {
    return new Set([...rules.fields, ...rules.blocks].filter((r) => r.required).map((r) => r.name));
}
/** Extract all documents from the given pages. Units without the `skipWithout` field are dropped. */
function extractDocuments(pages, rules) {
    const units = splitUnits(pages, rules);
    const documents = [];
    for (const unit of units) {
        const lines = splitLines(unit.text);
        if (!lines.length)
            continue;
        const fields = {};
        const missing = [];
        const warnings = [...rules.warnings];
        for (const field of rules.fields) {
            const value = readField(field, unit.text, lines);
            fields[field.name] = value;
            if (value === null || value === undefined)
                missing.push(field.name);
        }
        if (rules.pageSplit.skipWithout && fields[rules.pageSplit.skipWithout] == null)
            continue;
        for (const block of rules.blocks) {
            const raw = readBlock(lines, block.start, block.end, block.maxLines);
            if (raw === null || raw.length === 0) {
                fields[block.name] = null;
                missing.push(block.name);
                continue;
            }
            fields[block.name] = block.transform === 'lines' ? raw : (0, transforms_de_1.applyTransform)(block.transform, raw);
        }
        const breakdown = readTaxLines(lines, rules);
        if (rules.taxLines)
            fields.taxBreakdown = breakdown;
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
        if (rules.notes)
            fields.notes = notes;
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
function missingRequired(doc, rules) {
    const required = requiredNames(rules);
    return doc.missing.filter((name) => required.has(name));
}
//# sourceMappingURL=extract.js.map