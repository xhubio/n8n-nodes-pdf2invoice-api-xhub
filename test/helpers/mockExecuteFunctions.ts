import type { IBinaryData, IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

interface MockOverrides {
	nodeParameters?: Record<string, unknown>;
	continueOnFail?: boolean;
	items?: INodeExecutionData[];
	binaryBuffers?: Record<string, Buffer>;
}

/**
 * Minimal IExecuteFunctions for operation tests. No credentials, no HTTP —
 * this node is purely local. `getBinaryDataBuffer(i, prop)` returns the
 * buffer registered under `prop` in `binaryBuffers`. A parameter value that
 * is a function is called with the item index — for per-item values
 * (`rules: (i) => RULES[i]`) or to simulate a failing expression.
 */
export function createMockExecuteFunctions(overrides: MockOverrides = {}): IExecuteFunctions {
	const nodeParameters = overrides.nodeParameters ?? {};
	const items = overrides.items ?? [];
	const buffers = overrides.binaryBuffers ?? {};

	return {
		getNodeParameter: jest
			.fn()
			.mockImplementation((name: string, index: number, fallback?: unknown) => {
				if (name in nodeParameters) {
					const value = nodeParameters[name];
					return typeof value === 'function' ? (value as (i: number) => unknown)(index) : value;
				}
				if (fallback !== undefined) return fallback;
				throw new Error(`Parameter "${name}" not found in mock`);
			}),
		getInputData: jest.fn().mockReturnValue(items),
		getNode: jest.fn().mockReturnValue({
			name: 'PDF → Invoice (xhub)',
			type: 'n8n-nodes-pdf2invoice-api-xhub.pdf2InvoiceXhub',
			typeVersion: 1,
			position: [0, 0],
		}),
		continueOnFail: jest.fn().mockReturnValue(overrides.continueOnFail ?? false),
		helpers: {
			getBinaryDataBuffer: jest.fn().mockImplementation(async (_i: number, prop: string) => {
				if (!(prop in buffers)) throw new Error(`No binary buffer registered for "${prop}"`);
				return buffers[prop];
			}),
		},
	} as unknown as IExecuteFunctions;
}

export function createMockItem(
	json: IDataObject = {},
	binary?: Record<string, IBinaryData>,
): INodeExecutionData {
	const item: INodeExecutionData = { json };
	if (binary) item.binary = binary;
	return item;
}
