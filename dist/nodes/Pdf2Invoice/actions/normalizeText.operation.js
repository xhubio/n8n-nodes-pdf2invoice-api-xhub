"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.description = void 0;
exports.execute = execute;
const n8n_workflow_1 = require("n8n-workflow");
const normalize_1 = require("../../../shared/normalize");
const params_1 = require("../../../shared/params");
exports.description = [
    {
        displayName: 'Text',
        name: 'text',
        type: 'json',
        default: '={{ $json.text }}',
        required: true,
        displayOptions: { show: { operation: ['normalizeText'] } },
        description: 'Output of the "Extract from File" (PDF) node: one string, or one string per page when "Join Pages" is off. Cleaned page by page.',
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
                description: 'Number of pages of the PDF (`numpages` of the Extract node). 0 = number of page texts.',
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
                description: 'Below this many characters per page the PDF is flagged as a likely scan without text layer',
            },
        ],
    },
];
async function execute(items) {
    const returnData = [];
    for (let i = 0; i < items.length; i++) {
        try {
            const text = (0, params_1.readJsonParam)(this, 'text', i);
            const options = this.getNodeParameter('options', i, {});
            const info = (0, params_1.coerceJson)(options.pdfInfo ?? null);
            const metadata = (0, params_1.coerceJson)(options.pdfMetadata ?? null);
            const result = (0, normalize_1.normalizeText)(text, {
                scanThresholdCharsPerPage: Number(options.scanThresholdCharsPerPage ?? 100),
                pageCount: Number(options.pageCount ?? 0) || undefined,
                info: (0, params_1.isRecord)(info) ? info : null,
                metadata: (0, params_1.isRecord)(metadata) ? metadata : null,
            });
            const includeInput = options.includeInput !== false;
            returnData.push({
                json: {
                    ...(includeInput ? items[i].json : {}),
                    text: result.text,
                    pages: result.pages,
                    stats: result.stats,
                    meta: result.meta,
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
//# sourceMappingURL=normalizeText.operation.js.map