"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Pdf2InvoiceXhub = void 0;
const n8n_workflow_1 = require("n8n-workflow");
const actions = __importStar(require("./actions"));
/**
 * PDF → Invoice (xhub): turns the text of a legacy PDF invoice into the
 * EN 16931 invoice object that invoice-api.xhub validates and generates.
 *
 * Everything runs locally in n8n — no credentials, no network, no runtime
 * dependencies. Validate and Generate stay with n8n-nodes-invoice-api-xhub.
 */
class Pdf2InvoiceXhub {
    description = {
        displayName: 'PDF → Invoice (xhub)',
        name: 'pdf2InvoiceXhub',
        icon: 'file:pdf2Invoice.svg',
        group: ['transform'],
        version: 1,
        usableAsTool: true,
        subtitle: '={{$parameter["operation"]}}',
        description: 'Read legacy PDF invoices with rules, assemble EN 16931 invoice data with checks, fingerprint and de-duplicate — pairs with invoice-api.xhub',
        defaults: {
            name: 'PDF → Invoice (xhub)',
        },
        // eslint-disable-next-line n8n-nodes-base/node-class-description-inputs-wrong-regular-node
        inputs: [n8n_workflow_1.NodeConnectionTypes.Main],
        // eslint-disable-next-line n8n-nodes-base/node-class-description-outputs-wrong
        outputs: [n8n_workflow_1.NodeConnectionTypes.Main],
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
                        description: 'Build the EN 16931 invoice object from extracted fields, seller and buyer — with arithmetic and completeness checks',
                        action: 'Assemble an EN 16931 invoice',
                    },
                    {
                        name: 'Check Duplicate',
                        value: 'checkDuplicate',
                        description: 'Look the fingerprint up in a JSON-Lines log to find out whether this document was already processed',
                        action: 'Check a document for duplicates',
                    },
                    {
                        name: 'Extract Fields',
                        value: 'extractFields',
                        description: 'Read fields, address block, line items and notes from page text with a rule set — one item per document',
                        action: 'Extract fields with rules',
                    },
                    {
                        name: 'Fingerprint',
                        value: 'fingerprint',
                        description: 'Content hash of the invoice data (identical to the payloadHash of invoice-api.xhub) and a stable file name',
                        action: 'Fingerprint invoice data',
                    },
                    {
                        name: 'Normalize Text',
                        value: 'normalizeText',
                        description: 'Clean the text of "Extract from File" page by page and flag scans without text layer',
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
    async execute() {
        const items = this.getInputData();
        const operation = this.getNodeParameter('operation', 0);
        let returnData;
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
                throw new n8n_workflow_1.NodeOperationError(this.getNode(), `Unknown operation: ${operation}`);
        }
        return [returnData];
    }
}
exports.Pdf2InvoiceXhub = Pdf2InvoiceXhub;
//# sourceMappingURL=Pdf2InvoiceXhub.node.js.map