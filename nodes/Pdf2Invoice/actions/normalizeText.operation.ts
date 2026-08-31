import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { normalizeText } from '../../../shared/normalize';
import { coerceJson, failureItem, isRecord, readJsonParam } from '../../../shared/params';

export const description: INodeProperties[] = [
	{
		displayName: 'Text',
		name: 'text',
		type: 'json',
		default: '={{ $json.text }}',
		required: true,
		displayOptions: { show: { operation: ['normalizeText'] } },
		description:
			'Output of the "Extract from File" (PDF) node: one string, or one string per page when "Join Pages" is off. Cleaned page by page.',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { operation: ['normalizeText'] } },
		options: [
			{
				displayName: 'Include Input Fields',
				name: 'includeInput',
				type: 'boolean',
				default: true,
				description: 'Whether to keep the incoming JSON fields in the output item',
			},
			{
				displayName: 'Page Count',
				name: 'pageCount',
				type: 'number',
				default: 0,
				description:
					'Number of pages of the PDF (`numpages` of the Extract node). 0 = number of page texts.',
			},
			{
				displayName: 'PDF Info',
				name: 'pdfInfo',
				type: 'json',
				default: '={{ $json.info }}',
				description: 'The `info` object of the Extract node (Creator, Producer, CreationDate)',
			},
			{
				displayName: 'PDF Metadata',
				name: 'pdfMetadata',
				type: 'json',
				default: '={{ $json.metadata }}',
				description: 'The `metadata` (XMP) object of the Extract node',
			},
			{
				displayName: 'Scan Threshold (Characters per Page)',
				name: 'scanThresholdCharsPerPage',
				type: 'number',
				default: 100,
				description:
					'Below this many characters per page the PDF is flagged as a likely scan without text layer',
			},
		],
	},
];

export async function execute(
	this: IExecuteFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	const returnData: INodeExecutionData[] = [];

	for (let i = 0; i < items.length; i++) {
		try {
			const text = readJsonParam(this, 'text', i);
			const options = this.getNodeParameter('options', i, {}) as IDataObject;
			const info = coerceJson(options.pdfInfo ?? null);
			const metadata = coerceJson(options.pdfMetadata ?? null);

			const result = normalizeText(text, {
				scanThresholdCharsPerPage: Number(options.scanThresholdCharsPerPage ?? 100),
				pageCount: Number(options.pageCount ?? 0) || undefined,
				info: isRecord(info) ? info : null,
				metadata: isRecord(metadata) ? metadata : null,
			});

			const includeInput = options.includeInput !== false;
			returnData.push({
				json: {
					...(includeInput ? items[i].json : {}),
					text: result.text,
					pages: result.pages,
					stats: result.stats,
					meta: result.meta,
				} as IDataObject,
				binary: items[i].binary,
				pairedItem: { item: i },
			});
		} catch (error) {
			if (this.continueOnFail()) {
				returnData.push(failureItem(error, i));
				continue;
			}
			if (error instanceof NodeOperationError) throw error;
			throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
		}
	}

	return returnData;
}
