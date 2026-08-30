/**
 * Assemble the EN 16931 invoice object that invoice-api.xhub expects for
 * Validate and Generate from three sources:
 *
 *   1. fields    — what is printed on the document (Extract Fields)
 *   2. seller    — the issuing company: address, VAT id, bank account, contact
 *   3. buyer     — the recipient, either given directly or looked up in a
 *                  customer table by the name printed in the address block
 *
 * Source 3 is why a customer table exists: neither the buyer's e-mail nor the
 * Leitweg-ID is printed on a legacy PDF. Without them there is no recipient
 * and no buyer reference (BT-10 / BR-DE-15).
 *
 * The numbers are recomputed. What does not add up is reported, not sent.
 */
import { type Check } from './checks';
export interface SellerInput {
    name?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    countryCode?: string;
    vatId?: string;
    taxId?: string;
    email?: string;
    contact?: {
        name?: string;
        phone?: string;
        email?: string;
    };
    bankAccount?: {
        iban?: string;
        bic?: string;
        bankName?: string;
    };
}
export interface CustomerInput {
    name?: string;
    email?: string;
    /** Buyer reference (BT-10); Leitweg-ID for public-sector buyers. */
    leitwegId?: string;
    buyerReference?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    countryCode?: string;
    vatId?: string;
}
export interface AssembleDefaults {
    currency: string;
    taxRate: number;
    unit: string;
    /** Used when the document has no due date. */
    dueDays: number;
    paymentTermsInvoice: string;
    paymentTermsCreditNote: string;
    paymentMethodDetails: string;
    /** BT-10 is mandatory for German e-invoices in both ZUGFeRD and XRechnung. */
    requireBuyerReference: boolean;
    countryCode: string;
    tolerance: number;
}
export declare const DEFAULTS: AssembleDefaults;
export interface AssembleInput {
    fields: Record<string, unknown>;
    /** `auto` (default) reads `fields.documentType`, falls back to the sign of the total. */
    documentType?: 'auto' | 'invoice' | 'credit_note';
    seller: SellerInput;
    /** Customer table keyed by normalised buyer name (lower-case, single spaces). */
    customers?: Record<string, CustomerInput> | null;
    /** Buyer given directly — wins over the customer table. */
    buyer?: CustomerInput | null;
    defaults?: Partial<AssembleDefaults>;
}
export interface AssembleResult {
    invoice: Record<string, unknown>;
    checks: Check[];
    ok: boolean;
    documentType: 'invoice' | 'credit_note';
    customerFound: boolean;
    buyerKey: string | null;
    recipient: string | null;
}
/** buyer name → customer table key (lower-case, single spaces) */
export declare const customerKey: (name: unknown) => string;
export declare function assembleInvoice(input: AssembleInput): AssembleResult;
//# sourceMappingURL=assemble.d.ts.map