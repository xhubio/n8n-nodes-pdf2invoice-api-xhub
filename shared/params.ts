/** Parameter helpers shared by the operations. */
import type { IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

/**
 * A `json`-typed parameter arrives as an object/array when it was set by an
 * expression, or as a string when the user typed it. Strings that look like
 * JSON are parsed; everything else is returned as text.
 */
export function coerceJson(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	const s = value.trim();
	if (s === '') return null;
	if (/^[[{]/.test(s)) {
		try {
			return JSON.parse(s);
		} catch {
			return value;
		}
	}
	return value;
}

export function readJsonParam(
	ctx: IExecuteFunctions,
	name: string,
	index: number,
	fallback: unknown = null,
): unknown {
	return coerceJson(ctx.getNodeParameter(name, index, fallback));
}

export function requireObject(
	ctx: IExecuteFunctions,
	value: unknown,
	what: string,
	index: number,
): Record<string, unknown> {
	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		throw new NodeOperationError(ctx.getNode(), `${what} must be a JSON object.`, {
			itemIndex: index,
		});
	}
	return value as Record<string, unknown>;
}

export function isRecord(v: unknown): v is Record<string, unknown> {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** The standard error item for the continueOnFail branch. */
export function failureItem(error: unknown, index: number, extra: Record<string, unknown> = {}) {
	return {
		json: {
			success: false,
			error: error instanceof Error ? error.message : 'Unknown error',
			...extra,
		},
		pairedItem: { item: index },
	};
}
