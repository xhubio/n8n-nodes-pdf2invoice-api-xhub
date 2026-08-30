/** Check catalogue of Assemble Invoice. Codes are stable API for workflows. */
export declare const CHECK: {
    readonly MISSING_FIELD: "PDF2INV_MISSING_FIELD";
    readonly TOTALS_MISMATCH: "PDF2INV_TOTALS_MISMATCH";
    readonly TAX_MISMATCH: "PDF2INV_TAX_MISMATCH";
    readonly SELLER_INCOMPLETE: "PDF2INV_SELLER_INCOMPLETE";
    readonly SELLER_VATID_MISMATCH: "PDF2INV_SELLER_VATID_MISMATCH";
    readonly BUYER_UNKNOWN: "PDF2INV_BUYER_UNKNOWN";
    readonly BUYER_ADDRESS_INCOMPLETE: "PDF2INV_BUYER_ADDRESS_INCOMPLETE";
    readonly BUYER_REFERENCE_MISSING: "PDF2INV_BUYER_REFERENCE_MISSING";
    /** Credit note or correction without the number of the invoice it refers to (BT-25). Warning. */
    readonly REFERENCE_MISSING: "PDF2INV_REFERENCE_MISSING";
    readonly DOCUMENT_TYPE_AMBIGUOUS: "PDF2INV_DOCUMENT_TYPE_AMBIGUOUS";
    readonly DEFAULT_APPLIED: "PDF2INV_DEFAULT_APPLIED";
};
export type CheckCode = (typeof CHECK)[keyof typeof CHECK];
export type Severity = 'error' | 'warning';
export interface Check {
    code: CheckCode;
    severity: Severity;
    message: string;
    field?: string;
}
export declare class Checks {
    readonly list: Check[];
    error(code: CheckCode, message: string, field?: string): void;
    warning(code: CheckCode, message: string, field?: string): void;
    get ok(): boolean;
}
//# sourceMappingURL=checks.d.ts.map