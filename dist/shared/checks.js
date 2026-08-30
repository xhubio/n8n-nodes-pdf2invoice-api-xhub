"use strict";
/** Check catalogue of Assemble Invoice. Codes are stable API for workflows. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.Checks = exports.CHECK = void 0;
exports.CHECK = {
    MISSING_FIELD: 'PDF2INV_MISSING_FIELD',
    TOTALS_MISMATCH: 'PDF2INV_TOTALS_MISMATCH',
    TAX_MISMATCH: 'PDF2INV_TAX_MISMATCH',
    SELLER_INCOMPLETE: 'PDF2INV_SELLER_INCOMPLETE',
    SELLER_VATID_MISMATCH: 'PDF2INV_SELLER_VATID_MISMATCH',
    BUYER_UNKNOWN: 'PDF2INV_BUYER_UNKNOWN',
    BUYER_ADDRESS_INCOMPLETE: 'PDF2INV_BUYER_ADDRESS_INCOMPLETE',
    BUYER_REFERENCE_MISSING: 'PDF2INV_BUYER_REFERENCE_MISSING',
    /** Credit note or correction without the number of the invoice it refers to (BT-25). Warning. */
    REFERENCE_MISSING: 'PDF2INV_REFERENCE_MISSING',
    DOCUMENT_TYPE_AMBIGUOUS: 'PDF2INV_DOCUMENT_TYPE_AMBIGUOUS',
    DEFAULT_APPLIED: 'PDF2INV_DEFAULT_APPLIED',
};
class Checks {
    list = [];
    error(code, message, field) {
        this.list.push({ code, severity: 'error', message, ...(field ? { field } : {}) });
    }
    warning(code, message, field) {
        this.list.push({ code, severity: 'warning', message, ...(field ? { field } : {}) });
    }
    get ok() {
        return !this.list.some((c) => c.severity === 'error');
    }
}
exports.Checks = Checks;
//# sourceMappingURL=checks.js.map