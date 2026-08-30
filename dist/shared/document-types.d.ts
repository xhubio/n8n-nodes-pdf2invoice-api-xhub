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
export declare const DOCUMENT_TYPES: readonly ["invoice", "credit_note", "correction", "partial", "partial_construction", "partial_final_construction", "final_construction", "proforma", "self_billed"];
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
/** UNTDID 1001 code the API writes into BT-3 for each type. */
export declare const BT3_CODE: Record<DocumentType, number>;
export declare function isDocumentType(value: unknown): value is DocumentType;
//# sourceMappingURL=document-types.d.ts.map