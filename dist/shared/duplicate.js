"use strict";
/**
 * Duplicate guard across runs.
 *
 * The file name already carries the content fingerprint, so storing twice is
 * harmless — but sending twice is not. Before anything leaves the system, the
 * fingerprint is looked up in a JSON-Lines log: a line with an "ok" status
 * and the same hash means this exact document was already processed.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseJsonLines = parseJsonLines;
exports.sameFingerprint = sameFingerprint;
exports.findDuplicate = findDuplicate;
function parseJsonLines(text) {
    return String(text ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
        try {
            const v = JSON.parse(l);
            return v !== null && typeof v === 'object' ? v : null;
        }
        catch {
            return null;
        }
    })
        .filter((v) => v !== null);
}
/**
 * Two fingerprints denote the same document when they are equal or one is the
 * short form of the other — a prefix of at least 8 hex characters, whatever
 * length Fingerprint's *Short Hash Length* was set to. Case-insensitive.
 */
function sameFingerprint(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string')
        return false;
    const x = a.trim().toLowerCase();
    const y = b.trim().toLowerCase();
    if (!x || !y)
        return false;
    if (x === y)
        return true;
    const [short, long] = x.length <= y.length ? [x, y] : [y, x];
    return short.length >= 8 && long.startsWith(short);
}
function findDuplicate(logText, hash, options = {}) {
    const hashField = options.hashField ?? 'payloadHash';
    const fallback = options.fallbackHashField ?? 'fingerprint';
    const statusField = options.statusField ?? 'status';
    const ok = new Set((options.okValues ?? ['ok', 'generated', 'sent']).map((v) => v.toLowerCase()));
    const entries = parseJsonLines(logText);
    const previous = entries.find((e) => {
        const status = String(e[statusField] ?? '').toLowerCase();
        if (!ok.has(status))
            return false;
        return sameFingerprint(e[hashField], hash) || sameFingerprint(e[fallback], hash);
    }) ?? null;
    return { duplicate: previous !== null, previous, entries: entries.length };
}
//# sourceMappingURL=duplicate.js.map