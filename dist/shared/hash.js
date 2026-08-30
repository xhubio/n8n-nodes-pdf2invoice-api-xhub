"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sortKeysDeep = sortKeysDeep;
exports.canonicalJson = canonicalJson;
exports.payloadHash = payloadHash;
/**
 * Content fingerprint of an invoice payload.
 *
 * Byte-identical to `calculatePayloadHash()` in invoice-api.xhub
 * (invoice-backend `plugin-invoice-outbound/services/hash.service.ts`): keys
 * sorted recursively, `undefined` members dropped, arrays kept in order, no
 * whitespace, SHA-256 over the UTF-8 bytes, lower-case hex. The same invoice
 * data yields the same hash here and in the API's `payloadHash` response
 * field — so a file name chosen before Generate matches what the API reports.
 *
 * Do NOT use the API's `hash` for this: it is the SHA-256 of the produced
 * bytes, and a PDF carries a creation timestamp, so it changes on every call.
 *
 * Keep this in step with the backend. A parity fixture in test/ pins it.
 */
const node_crypto_1 = require("node:crypto");
function sortKeysDeep(value) {
    if (Array.isArray(value))
        return value.map(sortKeysDeep);
    if (value !== null && typeof value === 'object') {
        const source = value;
        const sorted = {};
        for (const key of Object.keys(source).sort()) {
            const member = source[key];
            if (member === undefined)
                continue;
            sorted[key] = sortKeysDeep(member);
        }
        return sorted;
    }
    return value;
}
function canonicalJson(value) {
    return JSON.stringify(sortKeysDeep(value));
}
/** SHA-256 (hex, 64 chars) over the canonical JSON of a payload. */
function payloadHash(payload) {
    return (0, node_crypto_1.createHash)('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}
//# sourceMappingURL=hash.js.map