"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.description = void 0;
exports.execute = execute;
const n8n_workflow_1 = require("n8n-workflow");
const assemble_1 = require("../../../shared/assemble");
const params_1 = require("../../../shared/params");
exports.description = [
    {
        displayName: 'Fields',
        name: 'fields',
        type: 'json',
        default: '={{ $json.fields }}',
        required: true,
        displayOptions: { show: { operation: ['assembleInvoice'] } },
        description: 'The extracted fields of one document (output of "Extract Fields")',
    },
    {
        displayName: 'Document Type',
        name: 'documentType',
        type: 'options',
        options: [
            {
                name: 'Auto',
                value: 'auto',
                description: 'From the fields (documentType), else from the sign of the total',
            },
            {
                name: 'Correction',
                value: 'correction',
                description: 'Corrected invoice replacing an earlier one (384) — amounts as printed',
            },
            {
                name: 'Credit Note',
                value: 'credit_note',
                description: 'Credit note (381) — positive amounts, the type carries the sign',
            },
            {
                name: 'Final Invoice (Construction)',
                value: 'final_construction',
                description: 'Schlussrechnung nach VOB (877)',
            },
            { name: 'Invoice', value: 'invoice', description: 'Invoice (380)' },
            {
                name: 'Partial Final Invoice (Construction)',
                value: 'partial_final_construction',
                description: 'Teilschlussrechnung nach VOB (876)',
            },
            {
                name: 'Partial Invoice',
                value: 'partial',
                description: 'Partial invoice for a delivered instalment (326)',
            },
            {
                name: 'Partial Invoice (Construction)',
                value: 'partial_construction',
                description: 'Abschlagsrechnung nach VOB (875)',
            },
        ],
        default: 'auto',
        displayOptions: { show: { operation: ['assembleInvoice'] } },
    },
    {
        displayName: 'Seller',
        name: 'seller',
        type: 'json',
        default: '',
        required: true,
        typeOptions: { rows: 8 },
        displayOptions: { show: { operation: ['assembleInvoice'] } },
        description: 'The issuing company: name, street, postalCode, city, countryCode, vatId, email, contact { name, phone, email }, bankAccount { iban, bic, bankName }. Contact and bank account are required by BR-DE-1/2.',
    },
    {
        displayName: 'Buyer From',
        name: 'buyerSource',
        type: 'options',
        noDataExpression: true,
        options: [
            { name: 'Buyer Object', value: 'buyer', description: 'A buyer object given directly' },
            {
                name: 'Customer Table',
                value: 'customers',
                description: 'Look the buyer up by the name printed in the address block',
            },
        ],
        default: 'customers',
        displayOptions: { show: { operation: ['assembleInvoice'] } },
    },
    {
        displayName: 'Customer Table',
        name: 'customers',
        type: 'json',
        default: '',
        typeOptions: { rows: 8 },
        displayOptions: { show: { operation: ['assembleInvoice'], buyerSource: ['customers'] } },
        description: 'Object keyed by buyer name (lower-case, single spaces): { "beispiel kunde ag": { name, email, leitwegId, street, postalCode, city, countryCode, vatId } }. E-mail and Leitweg-ID are never printed on the PDF — they must come from here.',
    },
    {
        displayName: 'Buyer',
        name: 'buyer',
        type: 'json',
        default: '',
        typeOptions: { rows: 6 },
        displayOptions: { show: { operation: ['assembleInvoice'], buyerSource: ['buyer'] } },
        description: 'Buyer object: name, email, leitwegId (or buyerReference), street, postalCode, city, countryCode, vatId. Missing address parts are taken from the document.',
    },
    {
        displayName: 'Defaults',
        name: 'defaults',
        type: 'collection',
        placeholder: 'Add Default',
        default: {},
        displayOptions: { show: { operation: ['assembleInvoice'] } },
        options: [
            {
                displayName: 'Allowance Reason',
                name: 'allowanceReason',
                type: 'string',
                default: 'Allowance as stated on the document',
                description: 'Reason of a document-level allowance when the document prints none (BT-97; BR-33 requires one)',
            },
            {
                displayName: 'Country Code',
                name: 'countryCode',
                type: 'string',
                default: 'DE',
                description: 'Country of the seller (countrySpecific.countryCode) when the seller object has none',
            },
            { displayName: 'Currency', name: 'currency', type: 'string', default: 'EUR' },
            {
                displayName: 'Due Days',
                name: 'dueDays',
                type: 'number',
                default: 0,
                description: 'Days after the issue date when the document has no due date',
            },
            {
                displayName: 'Payment Method Details',
                name: 'paymentMethodDetails',
                type: 'string',
                default: 'SEPA credit transfer to the account stated',
            },
            {
                displayName: 'Payment Terms (Credit Note)',
                name: 'paymentTermsCreditNote',
                type: 'string',
                default: 'Please quote the credit note number when offsetting.',
            },
            {
                displayName: 'Payment Terms (Invoice)',
                name: 'paymentTermsInvoice',
                type: 'string',
                default: 'Payable by {dueDate} without deduction.',
                description: '{dueDate} is replaced. Must not be empty (PEPPOL-EN16931-R008).',
            },
            {
                displayName: 'Require Buyer Reference',
                name: 'requireBuyerReference',
                type: 'boolean',
                default: true,
                description: 'Whether a missing buyer reference / Leitweg-ID (BT-10) is an error — Germany requires it in ZUGFeRD and XRechnung',
            },
            {
                displayName: 'Tax Rate (%)',
                name: 'taxRate',
                type: 'number',
                default: 19,
                description: 'Used when neither the line items nor the document state a rate',
            },
            {
                displayName: 'Tolerance',
                name: 'tolerance',
                type: 'number',
                default: 0.02,
                description: 'Maximum difference in currency units before totals count as a mismatch',
            },
            {
                displayName: 'Unit Code',
                name: 'unit',
                type: 'string',
                default: 'C62',
                description: 'UN/ECE Rec 20 unit for line items without one (C62 = piece)',
            },
        ],
    },
    {
        displayName: 'Options',
        name: 'options',
        type: 'collection',
        placeholder: 'Add Option',
        default: {},
        displayOptions: { show: { operation: ['assembleInvoice'] } },
        options: [
            {
                displayName: 'Fail on Errors',
                name: 'failOnError',
                type: 'boolean',
                default: false,
                description: 'Whether to fail the node when a check of severity error is raised (otherwise ok = false in the output)',
            },
            {
                displayName: 'Include Input Fields',
                name: 'includeInput',
                type: 'boolean',
                default: false,
                description: 'Whether to keep the incoming JSON fields in the output item',
            },
        ],
    },
];
async function execute(items) {
    const returnData = [];
    for (let i = 0; i < items.length; i++) {
        try {
            // `fields` may be null/empty when Extract Fields found no document — the
            // checks then report every missing field instead of aborting the workflow.
            const rawFields = (0, params_1.readJsonParam)(this, 'fields', i);
            const fields = rawFields === null || rawFields === undefined || rawFields === ''
                ? {}
                : (0, params_1.requireObject)(this, rawFields, 'Fields', i);
            const seller = (0, params_1.requireObject)(this, (0, params_1.readJsonParam)(this, 'seller', i), 'Seller', i);
            const documentType = this.getNodeParameter('documentType', i, 'auto');
            const buyerSource = this.getNodeParameter('buyerSource', i, 'customers');
            const defaults = this.getNodeParameter('defaults', i, {});
            const options = this.getNodeParameter('options', i, {});
            let customers = null;
            let buyer = null;
            if (buyerSource === 'buyer') {
                buyer = (0, params_1.requireObject)(this, (0, params_1.readJsonParam)(this, 'buyer', i), 'Buyer', i);
            }
            else {
                const raw = (0, params_1.readJsonParam)(this, 'customers', i);
                if (!(0, params_1.isRecord)(raw))
                    throw new n8n_workflow_1.NodeOperationError(this.getNode(), 'Customer Table must be a JSON object keyed by buyer name.', { itemIndex: i });
                customers = raw;
            }
            const result = (0, assemble_1.assembleInvoice)({ fields, documentType, seller, customers, buyer, defaults });
            const errors = result.checks.filter((c) => c.severity === 'error');
            if (options.failOnError === true && errors.length) {
                throw new n8n_workflow_1.NodeOperationError(this.getNode(), `Assemble failed with ${errors.length} error(s): ${errors.map((c) => `[${c.code}] ${c.message}`).join(' | ')}`, {
                    itemIndex: i,
                });
            }
            returnData.push({
                json: {
                    ...(options.includeInput === true ? items[i].json : {}),
                    ok: result.ok,
                    invoice: result.invoice,
                    checks: result.checks,
                    errorCount: errors.length,
                    warningCount: result.checks.length - errors.length,
                    documentType: result.documentType,
                    customerFound: result.customerFound,
                    buyerKey: result.buyerKey,
                    recipient: result.recipient,
                },
                binary: items[i].binary,
                pairedItem: { item: i },
            });
        }
        catch (error) {
            if (this.continueOnFail()) {
                returnData.push((0, params_1.failureItem)(error, i, { ok: false }));
                continue;
            }
            if (error instanceof n8n_workflow_1.NodeOperationError)
                throw error;
            throw new n8n_workflow_1.NodeOperationError(this.getNode(), error, { itemIndex: i });
        }
    }
    return returnData;
}
//# sourceMappingURL=assembleInvoice.operation.js.map