"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.coerceJson = coerceJson;
exports.readJsonParam = readJsonParam;
exports.requireObject = requireObject;
exports.isRecord = isRecord;
exports.failureItem = failureItem;
const n8n_workflow_1 = require("n8n-workflow");
/**
 * A `json`-typed parameter arrives as an object/array when it was set by an
 * expression, or as a string when the user typed it. Strings that look like
 * JSON are parsed; everything else is returned as text.
 */
function coerceJson(value) {
    if (typeof value !== 'string')
        return value;
    const s = value.trim();
    if (s === '')
        return null;
    if (/^[[{]/.test(s)) {
        try {
            return JSON.parse(s);
        }
        catch {
            return value;
        }
    }
    return value;
}
function readJsonParam(ctx, name, index, fallback = null) {
    return coerceJson(ctx.getNodeParameter(name, index, fallback));
}
function requireObject(ctx, value, what, index) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new n8n_workflow_1.NodeOperationError(ctx.getNode(), `${what} must be a JSON object.`, {
            itemIndex: index,
        });
    }
    return value;
}
function isRecord(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
}
/** The standard error item for the continueOnFail branch. */
function failureItem(error, index, extra = {}) {
    return {
        json: {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
            ...extra,
        },
        pairedItem: { item: index },
    };
}
//# sourceMappingURL=params.js.map