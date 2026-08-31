import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import * as actions from './actions';

/**
 * PDF → Invoice (xhub): turns the text of a legacy PDF invoice into the
 * EN 16931 invoice object that invoice-api.xhub validates and generates.
 *
 * Everything runs locally in n8n — no credentials, no network, no runtime
 * dependencies. Validate and Generate stay with n8n-nodes-invoice-api-xhub.
 */
export class Pdf2InvoiceXhub implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'PDF → Invoice (xhub)',
		name: 'pdf2InvoiceXhub',
		icon: 'file:pdf2Invoice.svg',
		group: ['transform'],
		version: 1,
		usableAsTool: true,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Read legacy PDF invoices with rules, assemble EN 16931 invoice data with checks, fingerprint and de-duplicate — pairs with invoice-api.xhub',
		defaults: {
			name: 'PDF → Invoice (xhub)',
		},
		// eslint-disable-next-line n8n-nodes-base/node-class-description-inputs-wrong-regular-node
		inputs: [NodeConnectionTypes.Main],
		// eslint-disable-next-line n8n-nodes-base/node-class-description-outputs-wrong
		outputs: [NodeConnectionTypes.Main],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Assemble Invoice',
						value: 'assembleInvoice',
						description:
							'Build the EN 16931 invoice object from extracted fields, seller and buyer — with arithmetic and completeness checks',
						action: 'Assemble an EN 16931 invoice',
					},
					{
						name: 'Check Duplicate',
						value: 'checkDuplicate',
						description:
							'Look the fingerprint up in a JSON-Lines log to find out whether this document was already processed',
						action: 'Check a document for duplicates',
					},
					{
						name: 'Extract Fields',
						value: 'extractFields',
						description:
							'Read fields, address block, line items and notes from page text with a rule set — one item per document',
						action: 'Extract fields with rules',
					},
					{
						name: 'Fingerprint',
						value: 'fingerprint',
						description:
							'Content hash of the invoice data (identical to the payloadHash of invoice-api.xhub) and a stable file name',
						action: 'Fingerprint invoice data',
					},
					{
						name: 'Normalize Text',
						value: 'normalizeText',
						description:
							'Clean the text of "Extract from File" page by page and flag scans without text layer',
						action: 'Normalize PDF text',
					},
				],
				default: 'normalizeText',
			},
			...actions.normalizeText.description,
			...actions.extractFields.description,
			...actions.assembleInvoice.description,
			...actions.fingerprint.description,
			...actions.checkDuplicate.description,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const operation = this.getNodeParameter('operation', 0) as string;

		let returnData: INodeExecutionData[];

		switch (operation) {
			case 'normalizeText':
				returnData = await actions.normalizeText.execute.call(this, items);
				break;
			case 'extractFields':
				returnData = await actions.extractFields.execute.call(this, items);
				break;
			case 'assembleInvoice':
				returnData = await actions.assembleInvoice.execute.call(this, items);
				break;
			case 'fingerprint':
				returnData = await actions.fingerprint.execute.call(this, items);
				break;
			case 'checkDuplicate':
				returnData = await actions.checkDuplicate.execute.call(this, items);
				break;
			default:
				throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`);
		}

		return [returnData];
	}
}
