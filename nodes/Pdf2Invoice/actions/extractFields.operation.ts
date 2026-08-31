import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { extractDocuments, missingRequired } from '../../../shared/extract';
import { toPageStrings } from '../../../shared/normalize';
import { coerceJson, failureItem, readJsonParam } from '../../../shared/params';
import { getPreset } from '../../../shared/presets';
import { type CompiledRules, RulesError, loadRules } from '../../../shared/rules';

export const description: INodeProperties[] = [
	{
		displayName: 'Pages',
		name: 'pages',
		type: 'json',
		default: '={{ $json.text }}',
		required: true,
		displayOptions: { show: { operation: ['extractFields'] } },
		description:
			'Page texts from "Normalize Text" (or the Extract node): a string, an array of strings, or an array of { text } objects',
	},
	{
		displayName: 'Rules',
		name: 'rulesSource',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Custom Rules',
				value: 'custom',
				description: 'A rule set JSON of your own (see docs/RULES.md)',
			},
			{
				name: 'Generic Correction (DE)',
				value: 'generic-correction-de',
				description:
					'Example layout: corrected invoice (384) with the referenced invoice; a Storno lands as credit note (381)',
			},
			{
				name: 'Generic Credit Note (DE)',
				value: 'generic-credit-note-de',
				description: 'Example layout: credit note with reduced VAT and a single collection item',
			},
			{
				name: 'Generic Invoice (DE)',
				value: 'generic-invoice-de',
				description: 'Example layout: label/value invoice with one line item per line',
			},
			{
				name: 'Generic Partial Invoice (DE)',
				value: 'generic-partial-invoice-de',
				description:
					'Example layout: partial invoice (326) with prepaid instalments and amount due; construction codes 875-877 go into documentType.match',
			},
		],
		default: 'generic-invoice-de',
		displayOptions: { show: { operation: ['extractFields'] } },
		description:
			'Which rule set reads the document. Presets are starting points — copy one into Custom Rules and adapt the patterns to your template.',
	},
	{
		displayName: 'Custom Rules (JSON)',
		name: 'rules',
		type: 'json',
		default: '',
		typeOptions: { rows: 12 },
		displayOptions: { show: { operation: ['extractFields'], rulesSource: ['custom'] } },
		description: 'Rule set (DSL v0) as JSON: pageSplit, documentType, fields, blocks, items, notes',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { operation: ['extractFields'] } },
		options: [
			{
				displayName: 'Include Input Fields',
				name: 'includeInput',
				type: 'boolean',
				default: false,
				description: 'Whether to copy the incoming JSON fields into every document item',
			},
			{
				displayName: 'Include Unit Text',
				name: 'includeText',
				type: 'boolean',
				default: false,
				description:
					'Whether to include the text of the document unit in the output (for debugging rules)',
			},
			{
				displayName: 'Likely Scanned',
				name: 'isLikelyScanned',
				type: 'boolean',
				default: false,
				description:
					'Whether the PDF was flagged as a scan without text layer — take it from stats.isLikelyScanned of "Normalize Text"',
			},
			{
				displayName: 'When No Document Is Found',
				name: 'noDocumentBehaviour',
				type: 'options',
				options: [
					{
						name: 'Emit Empty Item',
						value: 'item',
						description: 'One item with documentsFound = 0 and the reason in warnings',
					},
					{
						name: 'Skip Item',
						value: 'skip',
						description: 'Nothing is emitted for this input item',
					},
					{
						name: 'Throw Error',
						value: 'error',
						description: 'The node fails (or the item goes to the error output)',
					},
				],
				default: 'item',
			},
		],
	},
];

export async function execute(
	this: IExecuteFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	const returnData: INodeExecutionData[] = [];

	// Custom rules may come from an expression and differ per item — every distinct
	// rule set is compiled once (the usual case, one JSON for all items, compiles once).
	const cache = new Map<string, CompiledRules>();

	for (let i = 0; i < items.length; i++) {
		try {
			const options = this.getNodeParameter('options', i, {}) as IDataObject;
			const includeInput = options.includeInput === true;
			const base = includeInput ? items[i].json : {};

			const source = this.getNodeParameter('rulesSource', i) as string;
			const rawRules = source === 'custom' ? this.getNodeParameter('rules', i, '') : null;
			const cacheKey =
				source === 'custom'
					? `custom:${typeof rawRules === 'string' ? rawRules : JSON.stringify(rawRules)}`
					: `preset:${source}`;
			let compiled = cache.get(cacheKey);
			if (!compiled) {
				try {
					compiled = loadRules(source === 'custom' ? coerceJson(rawRules) : getPreset(source));
				} catch (e) {
					const message = e instanceof RulesError ? e.message : `Rules: ${(e as Error).message}`;
					throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
				}
				cache.set(cacheKey, compiled);
			}

			if (options.isLikelyScanned === true) {
				throw new NodeOperationError(
					this.getNode(),
					'The PDF has no text layer (likely a scan). This node reads text only — add OCR in front of it or ask for the original PDF.',
					{ itemIndex: i },
				);
			}

			const pages = toPageStrings(readJsonParam(this, 'pages', i));
			const documents = extractDocuments(pages, compiled);

			if (!documents.length) {
				const behaviour = String(options.noDocumentBehaviour ?? 'item');
				const reason = `No document recognised in ${pages.length} page(s) with rule set "${source}" — no unit carries the field "${compiled.pageSplit.skipWithout ?? '(none)'}". Either the template changed or the rules do not match this layout.`;
				if (behaviour === 'error')
					throw new NodeOperationError(this.getNode(), reason, { itemIndex: i });
				if (behaviour === 'item') {
					returnData.push({
						json: {
							...base,
							documentsFound: 0,
							document: null,
							fields: {},
							missing: [],
							missingRequired: [],
							warnings: [reason],
						} as IDataObject,
						binary: items[i].binary,
						pairedItem: { item: i },
					});
				}
				continue;
			}

			for (const doc of documents) {
				const unitText =
					options.includeText === true
						? pages.slice(doc.document.pageRange[0] - 1, doc.document.pageRange[1]).join('\n\n')
						: undefined;
				returnData.push({
					json: {
						...base,
						documentsFound: documents.length,
						document: doc.document,
						fields: doc.fields,
						missing: doc.missing,
						missingRequired: missingRequired(doc, compiled),
						warnings: doc.warnings,
						...(unitText !== undefined ? { unitText } : {}),
					} as IDataObject,
					binary: items[i].binary,
					pairedItem: { item: i },
				});
			}
		} catch (error) {
			if (this.continueOnFail()) {
				returnData.push(failureItem(error, i, { documentsFound: 0 }));
				continue;
			}
			if (error instanceof NodeOperationError) throw error;
			throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
		}
	}

	return returnData;
}
