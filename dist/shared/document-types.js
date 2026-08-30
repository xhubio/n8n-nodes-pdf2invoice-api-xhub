"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BT3_CODE = exports.DOCUMENT_TYPES = void 0;
exports.isDocumentType = isDocumentType;
/**
 * Document types the API accepts as `invoice.type`, with their BT-3 codes
 * (UNTDID 1001). For Germany, XRechnung and ZUGFeRD accept every type but
 * `proforma` (325 → HTTP 422). Where a target format has no code for a type
 * (Peppol BIS outside DE→DE for 326/384) the API issues 380 and warns with
 * DOCUMENT_TYPE_FALLBACK — never silently.
 *
 * Only `credit_note` carries the sign: a credit note printed with negative
 * amounts becomes positive amounts under type 381 (BR-27). Every other type
 * keeps the printed sign — a corrected invoice (384) is the corrected
 * document, not its reversal.
 */
exports.DOCUMENT_TYPES = [
    'invoice',
    'credit_note',
    'correction',
    'partial',
    'partial_construction',
    'partial_final_construction',
    'final_construction',
    'proforma',
    'self_billed',
];
/** UNTDID 1001 code the API writes into BT-3 for each type. */
exports.BT3_CODE = {
    invoice: 380,
    credit_note: 381,
    correction: 384,
    partial: 326,
    partial_construction: 875,
    partial_final_construction: 876,
    final_construction: 877,
    proforma: 325,
    self_billed: 389,
};
function isDocumentType(value) {
    return typeof value === 'string' && exports.DOCUMENT_TYPES.includes(value);
}
//# sourceMappingURL=document-types.js.map