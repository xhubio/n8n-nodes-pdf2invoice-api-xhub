"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.description = void 0;
exports.execute = execute;
const n8n_workflow_1 = require("n8n-workflow");
const filename_1 = require("../../../shared/filename");
const hash_1 = require("../../../shared/hash");
const params_1 = require("../../../shared/params");
exports.description = [
    {
        displayName: 'Invoice',
        name: 'invoice',
        type: 'json',
        default: '={{ $json.invoice }}',
        required: true,
        displayOptions: { show: { operation: ['fingerprint'] } },
        description: 'The invoice object that goes to invoice-api.xhub (output of "Assemble Invoice"). The hash equals the payloadHash the API returns for the same data.',
    },
    {
        displayName: 'Format',
        name: 'format',
        type: 'string',
        default: 'zugferd',
        displayOptions: { show: { operation: ['fingerprint'] } },
        description: 'Target format of the e-invoice, used in the file name (zugferd, facturx, xrechnung, ubl, cii)',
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
                description: 'MIME type of the generated document (from the Generate response) to derive the extension',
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
async function execute(items) {
    const returnData = [];
    for (let i = 0; i < items.length; i++) {
        try {
            const invoice = (0, params_1.requireObject)(this, (0, params_1.readJsonParam)(this, 'invoice', i), 'Invoice', i);
            const format = String(this.getNodeParameter('format', i, 'zugferd') ?? 'zugferd');
            const options = this.getNodeParameter('options', i, {});
            const hash = (0, hash_1.payloadHash)(invoice);
            const shortLength = Number(options.shortLength ?? 8) || 8;
            const ext = options.extension && options.extension !== 'auto'
                ? String(options.extension)
                : (0, filename_1.extensionFor)(format, options.mimeType || null);
            const fileName = (0, filename_1.buildFileName)({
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
                },
                binary: items[i].binary,
                pairedItem: { item: i },
            });
        }
        catch (error) {
            if (this.continueOnFail()) {
                returnData.push((0, params_1.failureItem)(error, i));
                continue;
            }
            if (error instanceof n8n_workflow_1.NodeOperationError)
                throw error;
            throw new n8n_workflow_1.NodeOperationError(this.getNode(), error, { itemIndex: i });
        }
    }
    return returnData;
}
//# sourceMappingURL=fingerprint.operation.js.map