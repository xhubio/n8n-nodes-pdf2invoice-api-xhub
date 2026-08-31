import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { buildFileName, extensionFor } from '../../../shared/filename';
import { payloadHash } from '../../../shared/hash';
import { failureItem, readJsonParam, requireObject } from '../../../shared/params';

export const description: INodeProperties[] = [
	{
		displayName: 'Invoice',
		name: 'invoice',
		type: 'json',
		default: '={{ $json.invoice }}',
		required: true,
		displayOptions: { show: { operation: ['fingerprint'] } },
		description:
			'The invoice object that goes to invoice-api.xhub (output of "Assemble Invoice"). The hash equals the payloadHash the API returns for the same data.',
	},
	{
		displayName: 'Format',
		name: 'format',
		type: 'string',
		default: 'zugferd',
		displayOptions: { show: { operation: ['fingerprint'] } },
		description:
			'Target format of the e-invoice, used in the file name (zugferd, facturx, xrechnung, ubl, cii)',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { operation: ['fingerprint'] } },
		options: [
			{
				displayName: 'Extension',
				name: 'extension',
				type: 'options',
				options: [
					{
						name: 'Auto',
						value: 'auto',
						description: 'PDF for ZUGFeRD/Factur-X/PDF, XML otherwise (or from MIME Type)',
					},
					{ name: 'PDF', value: 'pdf' },
					{ name: 'XML', value: 'xml' },
				],
				default: 'auto',
			},
			{
				displayName: 'Include Input Fields',
				name: 'includeInput',
				type: 'boolean',
				default: true,
				description: 'Whether to keep the incoming JSON fields in the output item',
			},
			{
				displayName: 'MIME Type',
				name: 'mimeType',
				type: 'string',
				default: '',
				description:
					'MIME type of the generated document (from the Generate response) to derive the extension',
			},
			{
				displayName: 'Short Hash Length',
				name: 'shortLength',
				type: 'number',
				default: 8,
				description: 'How many hex characters of the hash go into the file name',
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
			const invoice = requireObject(this, readJsonParam(this, 'invoice', i), 'Invoice', i);
			const format = String(this.getNodeParameter('format', i, 'zugferd') ?? 'zugferd');
			const options = this.getNodeParameter('options', i, {}) as IDataObject;

			const hash = payloadHash(invoice);
			const shortLength = Number(options.shortLength ?? 8) || 8;
			const ext =
				options.extension && options.extension !== 'auto'
					? String(options.extension)
					: extensionFor(format, (options.mimeType as string) || null);
			const fileName = buildFileName({
				issueDate: typeof invoice.issueDate === 'string' ? invoice.issueDate : null,
				invoiceNumber: typeof invoice.invoiceNumber === 'string' ? invoice.invoiceNumber : null,
				format,
				hash,
				extension: ext,
				shortLength,
			});

			returnData.push({
				json: {
					...(options.includeInput !== false ? items[i].json : {}),
					payloadHash: hash,
					shortHash: hash.slice(0, shortLength),
					fileName,
					extension: ext,
					format,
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
