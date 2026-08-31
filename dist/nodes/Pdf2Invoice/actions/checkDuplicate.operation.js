"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.description = void 0;
exports.execute = execute;
const n8n_workflow_1 = require("n8n-workflow");
const duplicate_1 = require("../../../shared/duplicate");
const params_1 = require("../../../shared/params");
exports.description = [
    {
        displayName: 'Payload Hash',
        name: 'payloadHash',
        type: 'string',
        default: '={{ $json.payloadHash }}',
        required: true,
        displayOptions: { show: { operation: ['checkDuplicate'] } },
        description: 'The content fingerprint of the document (output of "Fingerprint" or the payloadHash of the API)',
    },
    {
        displayName: 'Log From',
        name: 'logSource',
        type: 'options',
        noDataExpression: true,
        options: [
            {
                name: 'Binary Property',
                value: 'binary',
                description: 'A JSON-Lines file read with "Read/Write Files from Disk"',
            },
            {
                name: 'Text',
                value: 'text',
                description: 'The log content as text (one JSON object per line)',
            },
        ],
        default: 'binary',
        displayOptions: { show: { operation: ['checkDuplicate'] } },
    },
    {
        displayName: 'Binary Property',
        name: 'binaryPropertyName',
        type: 'string',
        default: 'data',
        displayOptions: { show: { operation: ['checkDuplicate'], logSource: ['binary'] } },
        description: 'Name of the binary property that holds the log file. A missing property counts as an empty log.',
    },
    {
        displayName: 'Log Text',
        name: 'log',
        type: 'json',
        default: '={{ $json.log }}',
        displayOptions: { show: { operation: ['checkDuplicate'], logSource: ['text'] } },
        description: 'JSON-Lines text: one object per line with a status and the fingerprint',
    },
    {
        displayName: 'Options',
        name: 'options',
        type: 'collection',
        placeholder: 'Add Option',
        default: {},
        displayOptions: { show: { operation: ['checkDuplicate'] } },
        options: [
            {
                displayName: 'Fallback Hash Field',
                name: 'fallbackHashField',
                type: 'string',
                default: 'fingerprint',
                description: 'Older log lines may carry the fingerprint under this name',
            },
            {
                displayName: 'Hash Field',
                name: 'hashField',
                type: 'string',
                default: 'payloadHash',
                description: 'Field of the log line that holds the fingerprint',
            },
            {
                displayName: 'Include Input Fields',
                name: 'includeInput',
                type: 'boolean',
                default: true,
                description: 'Whether to keep the incoming JSON fields in the output item',
            },
            {
                displayName: 'OK Status Values',
                name: 'okValues',
                type: 'string',
                default: 'ok,generated,sent',
                description: 'Comma-separated status values that mean "already processed"',
            },
            { displayName: 'Status Field', name: 'statusField', type: 'string', default: 'status' },
        ],
    },
];
async function execute(items) {
    const returnData = [];
    for (let i = 0; i < items.length; i++) {
        try {
            const hash = String(this.getNodeParameter('payloadHash', i, '') ?? '').trim();
            if (!/^[a-f0-9]{8,64}$/i.test(hash)) {
                throw new n8n_workflow_1.NodeOperationError(this.getNode(), `Payload Hash must be a hex string (got "${hash}").`, { itemIndex: i });
            }
            const source = this.getNodeParameter('logSource', i, 'binary');
            const options = this.getNodeParameter('options', i, {});
            let logText = '';
            let logFound = false;
            if (source === 'binary') {
                const prop = String(this.getNodeParameter('binaryPropertyName', i, 'data') ?? 'data');
                if (items[i].binary?.[prop]) {
                    logText = (await this.helpers.getBinaryDataBuffer(i, prop)).toString('utf8');
                    logFound = true;
                }
            }
            else {
                // Not coerced: a JSON-Lines text must stay text (a single line would parse as an object).
                const raw = this.getNodeParameter('log', i, '');
                logText =
                    typeof raw === 'string'
                        ? raw
                        : Array.isArray(raw)
                            ? raw.map((l) => JSON.stringify(l)).join('\n')
                            : raw && typeof raw === 'object'
                                ? JSON.stringify(raw)
                                : '';
                logFound = logText.trim() !== '';
            }
            const result = (0, duplicate_1.findDuplicate)(logText, hash, {
                hashField: options.hashField || 'payloadHash',
                fallbackHashField: options.fallbackHashField || 'fingerprint',
                statusField: options.statusField || 'status',
                okValues: String(options.okValues ?? 'ok,generated,sent')
                    .split(',')
                    .map((v) => v.trim())
                    .filter(Boolean),
            });
            returnData.push({
                json: {
                    ...(options.includeInput !== false ? items[i].json : {}),
                    duplicate: result.duplicate,
                    previous: result.previous,
                    logFound,
                    logEntries: result.entries,
                },
                binary: items[i].binary,
                pairedItem: { item: i },
            });
        }
        catch (error) {
            if (this.continueOnFail()) {
                returnData.push((0, params_1.failureItem)(error, i, { duplicate: false }));
                continue;
            }
            if (error instanceof n8n_workflow_1.NodeOperationError)
                throw error;
            throw new n8n_workflow_1.NodeOperationError(this.getNode(), error, { itemIndex: i });
        }
    }
    return returnData;
}
//# sourceMappingURL=checkDuplicate.operation.js.map