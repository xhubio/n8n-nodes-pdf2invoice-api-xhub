/** Parameter helpers shared by the operations. */
import type { IExecuteFunctions } from 'n8n-workflow';
/**
 * A `json`-typed parameter arrives as an object/array when it was set by an
 * expression, or as a string when the user typed it. Strings that look like
 * JSON are parsed; everything else is returned as text.
 */
export declare function coerceJson(value: unknown): unknown;
export declare function readJsonParam(ctx: IExecuteFunctions, name: string, index: number, fallback?: unknown): unknown;
export declare function requireObject(ctx: IExecuteFunctions, value: unknown, what: string, index: number): Record<string, unknown>;
export declare function isRecord(v: unknown): v is Record<string, unknown>;
/** The standard error item for the continueOnFail branch. */
export declare function failureItem(error: unknown, index: number, extra?: Record<string, unknown>): {
    json: {
        success: boolean;
        error: string;
    };
    pairedItem: {
        item: number;
    };
};
//# sourceMappingURL=params.d.ts.map