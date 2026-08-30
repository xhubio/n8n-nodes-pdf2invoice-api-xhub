"use strict";
/**
 * Value transforms for German-style documents (de-DE locale).
 *
 * Every transform returns `null` when it cannot read its input. Nothing here
 * guesses: a number that does not parse is `null`, not `0`; a date that does
 * not match is `null`, not "today". Missing values surface by name downstream.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRANSFORM_NAMES = exports.COUNTRIES = exports.MONTHS = void 0;
exports.textValue = textValue;
exports.idValue = idValue;
exports.parseNumberDe = parseNumberDe;
exports.parseDateDe = parseDateDe;
exports.parsePeriodDe = parsePeriodDe;
exports.normalizeVatId = normalizeVatId;
exports.normalizeIban = normalizeIban;
exports.addressFromLines = addressFromLines;
exports.applyTransform = applyTransform;
exports.roundCents = roundCents;
exports.MONTHS = {
    januar: 1,
    january: 1,
    jan: 1,
    februar: 2,
    february: 2,
    feb: 2,
    märz: 3,
    maerz: 3,
    march: 3,
    mär: 3,
    mar: 3,
    april: 4,
    apr: 4,
    mai: 5,
    may: 5,
    juni: 6,
    june: 6,
    jun: 6,
    juli: 7,
    july: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sep: 9,
    sept: 9,
    oktober: 10,
    october: 10,
    okt: 10,
    oct: 10,
    november: 11,
    nov: 11,
    dezember: 12,
    december: 12,
    dez: 12,
    dec: 12,
};
exports.COUNTRIES = {
    deutschland: 'DE',
    germany: 'DE',
    österreich: 'AT',
    oesterreich: 'AT',
    austria: 'AT',
    schweiz: 'CH',
    switzerland: 'CH',
    frankreich: 'FR',
    france: 'FR',
    niederlande: 'NL',
    netherlands: 'NL',
    belgien: 'BE',
    belgium: 'BE',
    italien: 'IT',
    italy: 'IT',
    spanien: 'ES',
    spain: 'ES',
    polen: 'PL',
    poland: 'PL',
    luxemburg: 'LU',
    luxembourg: 'LU',
};
/** Trimmed string or `null` for empty/absent input. */
function textValue(value) {
    if (value === null || value === undefined)
        return null;
    const s = String(value).trim();
    return s === '' ? null : s;
}
/** All whitespace removed — for identifiers that pdf text layers split ("RE- 2026 -0042"). */
function idValue(value) {
    const s = textValue(value);
    return s ? s.replace(/\s+/g, '') : null;
}
/**
 * "1.500,00" → 1500 · "1,500.00" → 1500 · "-1.991,11" → -1991.11 · "12,5" → 12.5
 * The decimal separator is the last `.` or `,` followed by one or two digits;
 * every other separator is a thousands separator.
 */
function parseNumberDe(value) {
    if (value === null || value === undefined)
        return null;
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : null;
    let t = String(value).replace(/\s/g, '');
    if (t === '')
        return null;
    const m = t.match(/[.,](\d{1,2})$/);
    if (m) {
        t = t.slice(0, -m[1].length - 1).replace(/[.,]/g, '') + '.' + m[1];
    }
    else {
        t = t.replace(/[.,]/g, '');
    }
    if (!/^-?\d+(\.\d+)?$/.test(t))
        return null;
    const n = Number.parseFloat(t);
    return Number.isFinite(n) ? n : null;
}
/** "14.07.2026" · "14. Juli 2026" · "14 Juli 2026" · "2026-07-14" → "2026-07-14" */
function parseDateDe(value) {
    if (value === null || value === undefined)
        return null;
    const str = String(value);
    let m = str.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m)
        return `${m[1]}-${m[2]}-${m[3]}`;
    m = str.match(/(\d{1,2})\.?\s*([A-Za-zÄÖÜäöü]+)\.?\s*(\d{4})/);
    if (m) {
        const month = exports.MONTHS[m[2].toLowerCase()];
        if (month)
            return `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    m = str.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (m)
        return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return null;
}
const DATE_TOKEN = /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}|\d{1,2}\.?\s*[A-Za-zÄÖÜäöü]+\.?\s*\d{4}/g;
const RANGE_SEPARATOR = /(?:^|\s)(?:-|–|—|bis|to)(?=\s|$)/i;
function monthPeriod(year, month) {
    if (!Number.isInteger(month) || month < 1 || month > 12)
        return null;
    const mm = String(month).padStart(2, '0');
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${String(days).padStart(2, '0')}` };
}
/**
 * "01.07.2026 – 31.07.2026" · "1. Juli 2026 bis 31. Juli 2026" · "Juli 2026" ·
 * "07/2026" · "07.2026" · "2026-07" → { start, end }. A single date is a
 * one-day period. A separator without a second date (pdf.js broke the line)
 * yields null — the end is never guessed.
 */
function parsePeriodDe(value) {
    if (value === null || value === undefined)
        return null;
    const str = String(value).trim();
    if (!str)
        return null;
    const tokens = str.match(DATE_TOKEN) ?? [];
    const dates = tokens.map(parseDateDe).filter((d) => d !== null);
    if (dates.length >= 2)
        return { start: dates[0], end: dates[1] };
    if (dates.length === 1) {
        const rest = tokens.reduce((s, t) => s.replace(t, ' '), str);
        return RANGE_SEPARATOR.test(rest) ? null : { start: dates[0], end: dates[0] };
    }
    let m = str.match(/^([A-Za-zÄÖÜäöü]+)\.?\s+(\d{4})$/);
    if (m) {
        const month = exports.MONTHS[m[1].toLowerCase()];
        return month ? monthPeriod(Number(m[2]), month) : null;
    }
    m = str.match(/^(\d{1,2})[./](\d{4})$/);
    if (m)
        return monthPeriod(Number(m[2]), Number(m[1]));
    m = str.match(/^(\d{4})-(\d{1,2})$/);
    if (m)
        return monthPeriod(Number(m[1]), Number(m[2]));
    return null;
}
/** "DE 123 456 789" → "DE123456789"; anything that is not a VAT id shape → null. */
function normalizeVatId(value) {
    const s = idValue(value)?.toUpperCase() ?? null;
    return s && s.length >= 5 && /^[A-Z]{2}[0-9A-Z]*\d[0-9A-Z]*$/.test(s) ? s : null;
}
/** "DE02 1203 0000 0000 2020 51" → "DE02120300000000202051"; wrong shape → null. */
function normalizeIban(value) {
    const s = idValue(value)?.toUpperCase() ?? null;
    return s && /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) ? s : null;
}
/**
 * Address block lines → structured address.
 * Line 1 = name, "12345 City" line = postal code + city, everything in
 * between = street, an optional trailing country line ("Deutschland", "DE").
 */
function addressFromLines(lines, defaultCountry = 'DE') {
    const z = (Array.isArray(lines) ? lines : String(lines ?? '').split('\n'))
        .map((l) => String(l).trim())
        .filter(Boolean);
    if (!z.length)
        return { name: null, street: null, postalCode: null, city: null, countryCode: defaultCountry };
    let country = null;
    const last = z[z.length - 1];
    if (exports.COUNTRIES[last.toLowerCase()]) {
        country = exports.COUNTRIES[last.toLowerCase()];
        z.pop();
    }
    else if (/^[A-Z]{2}$/.test(last)) {
        country = last;
        z.pop();
    }
    const iZip = z.findIndex((l) => /^(D-)?\d{4,5}\s+\S/.test(l));
    const m = iZip >= 0 ? z[iZip].match(/^(?:D-)?(\d{4,5})\s+(.+)$/) : null;
    return {
        name: z[0] ?? null,
        street: iZip > 1 ? z.slice(1, iZip).join(', ') : null,
        postalCode: m ? m[1] : null,
        city: m ? m[2] : null,
        countryCode: country ?? defaultCountry,
    };
}
exports.TRANSFORM_NAMES = [
    'text',
    'id',
    'number-de',
    'date-de',
    'period-de',
    'vat-id',
    'iban',
    'address-de',
    'lines',
];
/** Apply a named transform to a captured value (string) or block (lines). */
function applyTransform(name, value) {
    switch (name ?? 'text') {
        case 'text':
            return Array.isArray(value) ? textValue(value.join('\n')) : textValue(value);
        case 'id':
            return idValue(Array.isArray(value) ? value.join(' ') : value);
        case 'number-de':
            return parseNumberDe(Array.isArray(value) ? value.join(' ') : value);
        case 'date-de':
            return parseDateDe(Array.isArray(value) ? value.join(' ') : value);
        case 'period-de':
            return parsePeriodDe(Array.isArray(value) ? value.join(' ') : value);
        case 'vat-id':
            return normalizeVatId(Array.isArray(value) ? value.join(' ') : value);
        case 'iban':
            return normalizeIban(Array.isArray(value) ? value.join(' ') : value);
        case 'address-de':
            return addressFromLines(value);
        case 'lines':
            return Array.isArray(value) ? value : String(value).split('\n');
        default:
            return textValue(Array.isArray(value) ? value.join('\n') : value);
    }
}
/** Round to cents. `null` stays `null`. */
function roundCents(n) {
    if (n === null || n === undefined || !Number.isFinite(n))
        return null;
    return Math.round(n * 100) / 100;
}
//# sourceMappingURL=transforms-de.js.map