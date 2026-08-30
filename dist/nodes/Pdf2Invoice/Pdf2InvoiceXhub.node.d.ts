import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
/**
 * PDF → Invoice (xhub): turns the text of a legacy PDF invoice into the
 * EN 16931 invoice object that invoice-api.xhub validates and generates.
 *
 * Everything runs locally in n8n — no credentials, no network, no runtime
 * dependencies. Validate and Generate stay with n8n-nodes-invoice-api-xhub.
 */
export declare class Pdf2InvoiceXhub implements INodeType {
    description: INodeTypeDescription;
    execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]>;
}
//# sourceMappingURL=Pdf2InvoiceXhub.node.d.ts.map