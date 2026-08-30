# n8n-nodes-pdf2invoice-api-xhub

n8n community node **PDF → Invoice (xhub)**: turns the text of legacy PDF invoices — the ones Word and Excel templates produce — into the EN 16931 invoice data that [invoice-api.xhub](https://invoice-api.xhub.io) validates and generates (XRechnung, ZUGFeRD, Factur-X, …).

Everything runs **locally in n8n**: no credentials, no network calls, no runtime dependencies. Rule-based, deterministic — the same PDF always yields the same result, nothing to pay per document, no language model.

It pairs with [`n8n-nodes-invoice-api-xhub`](https://www.npmjs.com/package/n8n-nodes-invoice-api-xhub), which does **Validate** and **Generate** against the API.

```
Extract from File (PDF) → Normalize Text → Extract Fields → Assemble Invoice
   → invoice-api.xhub: Validate → IF ok → Fingerprint → Check Duplicate → IF new
   → invoice-api.xhub: Generate → store · send · log
```

## Why

Companies that still write invoices in Word or Excel must send e-invoices from 2027/2028 (Germany). Their PDFs are uniform — every field sits in the same place every time — so a handful of rules reads them reliably. This node packages what a first customer delivery needed as **eight Code nodes** into five operations, and turns the customer-specific part (the patterns of one template) into a **rule set JSON** instead of code.

## Operations

| Operation | Does |
|---|---|
| **Normalize Text** | Cleans the pages of *Extract from File* (hyphenation, spaces, blank lines), flags scans without text layer, reads PDF metadata |
| **Extract Fields** | Reads fields, address block, line items and notes with a rule set — **one item per document**; a PDF may carry several invoices |
| **Assemble Invoice** | Builds the EN 16931 `invoice` object from fields + seller + buyer/customer table — invoice, credit note, correction, partial and construction invoices, several VAT rates, prepaid amounts, one document allowance, referenced invoice, service period — recomputes totals (BR-S-09, BR-CO-16), checks BR-DE-1/2/15, BR-27, PEPPOL-R008 and returns `ok` and `checks[]` |
| **Fingerprint** | SHA-256 over the canonical invoice data — **identical to the `payloadHash` the API returns** — and a stable file name |
| **Check Duplicate** | Looks the fingerprint up in a JSON-Lines log: was this exact document processed before? |

Details: [docs/OPERATIONS.md](docs/OPERATIONS.md). Rule sets: [docs/RULES.md](docs/RULES.md).

## Installation

**n8n Cloud / UI:** Settings → Community Nodes → Install → `n8n-nodes-pdf2invoice-api-xhub`.

**Self-hosted:**

```bash
cd ~/.n8n/nodes
npm install n8n-nodes-pdf2invoice-api-xhub
# restart n8n
```

Requires Node.js **≥ 22.0**. For Validate/Generate install `n8n-nodes-invoice-api-xhub` as well.

## Quick start

1. **Extract from File** (operation *PDF*, *Join Pages* **off**) on the incoming PDF.
2. **PDF → Invoice (xhub) › Normalize Text** — defaults read `$json.text`, `$json.info`, `$json.metadata`.
3. **› Extract Fields** — pick a preset (*Generic Invoice*, *Credit Note*, *Partial Invoice* or *Correction (DE)*) to see the shape, then copy it into *Custom Rules* and adapt the patterns to your template (enable *Include Unit Text* to see what the rules see). The *Rules* selector is a fixed choice, not an expression — per-department rule sets go into *Custom Rules (JSON)* as an expression such as `{{ $json.department.rules }}`; every distinct rule set is compiled once per run.
4. **› Assemble Invoice** — paste your seller (address, VAT ID, contact, bank account) and a customer table `{ "<buyer name lower-case>": { email, leitwegId } }`. E-mail and Leitweg-ID are never printed on a PDF; they must come from here.
5. **invoice-api.xhub › Validate** with `{{ $json.invoice }}`; gate on `valid` (and `results[]` for format-level rules).
6. **› Fingerprint** → **Read/Write Files from Disk** (your log) → **› Check Duplicate** → IF `duplicate` is false → **invoice-api.xhub › Generate** → store as `{{ $json.fileName }}`, send, append a log line `{ "status": "ok", "payloadHash": … }`.

A ready-made workflow (template 06 "PDF invoices from mailbox → ZUGFeRD / XRechnung") is in the [n8n template gallery of invoice-api.xhub](https://invoice-api.xhub.io/docs/integrations/n8n/templates).

## A rule set in 20 lines

```json
{
  "version": 1,
  "pageSplit": { "mode": "perPage", "skipWithout": "invoiceNumber" },
  "documentType": { "creditNote": "^Gutschrift", "default": "invoice" },
  "fields": {
    "invoiceNumber": { "anchor": "Rechnungsnummer", "transform": "id", "required": true },
    "issueDate":     { "anchor": "Rechnungsdatum", "transform": "date-de", "required": true },
    "subtotal":      { "pattern": "^Nettobetrag\\s*(?<v>-?[\\d.,]+)\\s*EUR$", "transform": "number-de" },
    "taxRate":       { "pattern": "^\\+\\s*USt\\.?\\s*(?<v>[\\d,]+)\\s*%", "transform": "number-de" },
    "taxAmount":     { "pattern": "^\\+\\s*USt\\.?\\s*[\\d,]+\\s*%\\s*(?<v>-?[\\d.,]+)\\s*EUR$", "transform": "number-de" },
    "total":         { "pattern": "^Gesamtbetrag\\s*(?<v>-?[\\d.,]+)\\s*EUR$", "transform": "number-de", "required": true },
    "sellerVatId":   { "pattern": "USt-IdNr\\.?:?\\s*(?<v>[A-Z]{2}[0-9A-Z ]{4,})", "transform": "vat-id" }
  },
  "blocks": { "buyerAddress": { "start": "^Rechnungsempfänger:?$", "end": "^(?:Rechnung|Datum|Sehr geehrte)", "transform": "address-de" } },
  "items": { "line": "^(?<description>.+?)\\s+(?<netAmount>-?\\d[\\d.]*,\\d{2})\\s*EUR$", "exclude": ["^(?:Nettobetrag|\\+|Gesamtbetrag)"] }
}
```

A rule that does not match yields `null` and the name in `missing[]`. It never guesses.

## What it does not do (v0)

- No OCR — scanned PDFs have no text layer; the node says so and stops.
- No column coordinates or multi-column layouts; one label/value or one item per line.
- No API calls — validation and generation are the other node's job.

## Development

```bash
pnpm install
pnpm build        # tsc + icons + presets
pnpm lint         # eslint-plugin-n8n-nodes-base
pnpm test         # jest — unit, operation and round-trip tests, hash parity with the API
```

Hash parity: `test/fixtures/hash-parity.json` holds reference values produced by the API's own `calculatePayloadHash`. If the backend changes its canonicalisation, regenerate the fixture and adapt `shared/hash.ts`.

## License

[MIT](LICENSE) — BeeBack UG (haftungsbeschränkt) · [xhub.io](https://xhub.io)
