# Rule sets (DSL v0)

A rule set is a JSON document that tells **Extract Fields** where the values of one document layout sit and how to read them. One rule set per layout (per Word/Excel template). Rule sets are data, not code: a new customer or department means a new JSON, not a new Code node.

**Contract:** a rule that does not match yields `null` — never a guess — and the field name lands in `missing[]`. Required fields and blocks that are missing are listed first (`missingRequired` in the node output).

## Where the text comes from

The node reads the text that n8n's core node **Extract from File** (operation *PDF*, **Join Pages off**) produces — one string per page. Run **Normalize Text** first: it repairs hyphenation, collapses spaces and flags scans without a text layer. Patterns are written against *that* text, line by line. pdf.js groups lines differently from `pdftotext`; when writing rules, look at the actual node output (enable *Include Unit Text* in Extract Fields).

## Presets

Four presets — `generic-invoice-de`, `generic-credit-note-de`, `generic-partial-invoice-de` (Teil-/Abschlagsrechnung with prepaid instalments, amount due and a document allowance) and `generic-correction-de` (Rechnungskorrektur with the referenced invoice; a Storno lands as credit note) — read typical Word/Excel documents with **German or English labels** (`Rechnungsnummer` / `Invoice No.`, `Rechnungsempfänger` / `Bill to`, `Nettobetrag` / `Net total`, `USt` / `VAT`, …) and **German number and date formats** (`1.500,00 EUR`, `14.07.2026`, `14. Juli 2026`). Copy a preset into *Custom Rules (JSON)* to adapt it to a layout.

## Shape

```jsonc
{
  "version": 1,
  "locale": "de-DE",
  "pageSplit": { "mode": "perPage", "skipWithout": "invoiceNumber" },
  "documentType": { "creditNote": "^Gutschrift", "invoice": "^Rechnung(?:snummer|s-Nr\\.?)?\\s*:", "default": "invoice" },
  "fields": {
    "invoiceNumber": { "anchor": "Rechnungsnummer", "transform": "id", "required": true },
    "issueDate":     { "pattern": "^(?:Rechnungsdatum|Datum)\\s*:\\s*(?<v>.+)$", "transform": "date-de", "required": true },
    "total":         { "pattern": "^Gesamtbetrag\\s*(?<v>-?[\\d.,]+)\\s*EUR$", "transform": "number-de", "required": true }
  },
  "blocks": {
    "buyerAddress": { "start": "^Rechnungsempfänger:?$", "end": "^(?:Rechnung|Datum|Sehr geehrte)", "maxLines": 6, "transform": "address-de" }
  },
  "items": {
    "line": "^(?<description>.+?)\\s+(?:(?<quantity>\\d+(?:[.,]\\d+)?)\\s*[x×]\\s*(?<unitPrice>-?[\\d.,]+)\\s+)?(?<netAmount>-?\\d[\\d.]*,\\d{2})\\s*EUR$",
    "exclude": ["^(?:Nettobetrag|USt|Gesamtbetrag|\\+)"],
    "collectAs": null
  },
  "taxLines": { "line": "^\\+\\s*USt\\.?\\s*(?<taxRate>[\\d,]+)\\s*%\\s*(?<taxAmount>-?[\\d.,]+)\\s*EUR$" },
  "notes": { "lines": "^(?:Leistungszeitraum|Referenz)\\s*:" }
}
```

### `pageSplit`

| Key | Values | Meaning |
|---|---|---|
| `mode` | `perPage` (default) | Every page is a document candidate. One PDF may carry several invoices, one per page. |
| | `separator` | The joined text is split at every line matching `pattern` (the line starts a new document). |
| | `none` | The whole input is one document. |
| `pattern` | regex | Required for `separator`. |
| `skipWithout` | field name | A unit where this field is `null` is not a document (attachment, terms page) and is skipped. Set it to your document-number field. |

### `documentType`

`match`: an ordered list of `{ "type", "pattern" }`. Every entry is tested over all lines of the unit and the **first entry with a match wins**, whatever the line order — put specific labels before generic ones (`Teilrechnung` before `Rechnung`). `type` is one of the API's document types with its BT-3 code: `invoice` (380), `credit_note` (381), `correction` (384), `partial` (326), `partial_construction` (875), `partial_final_construction` (876), `final_construction` (877), `proforma` (325 — rejected by XRechnung), `self_billed` (389). The legacy keys `invoice` / `creditNote` still work and are tried *after* `match` (in that order); `default` may be any type. The result lands in `document.type` and `fields.documentType`.

**Assemble Invoice** treats `credit_note` as the only type that carries the sign: a credit note printed with negative amounts becomes positive amounts under type 381 (BR-27), a credit note printed positive stays positive, and a re-charged line inside a credit note becomes a negative-quantity line. Every other type keeps the printed sign — a `correction` is the corrected document, a reversal is usually a credit note. Which label means which type is a decision of the rule set: outside construction an Abschlags- or Schlussrechnung is an `invoice` (380) that reports the instalments already paid via `prepaidAmount` (BT-113); `partial` (326) is a partial invoice for a delivered instalment; the VOB codes are set explicitly:

```jsonc
"documentType": {
  "match": [
    { "type": "partial_construction", "pattern": "^Abschlagsrechnung" },
    { "type": "partial_final_construction", "pattern": "^Teilschlussrechnung" },
    { "type": "final_construction", "pattern": "^Schlussrechnung" },
    { "type": "credit_note", "pattern": "^(?:Storno|Gutschrift)" }
  ],
  "default": "invoice"
}
```

### `fields`

Each field has exactly one of:

- `anchor` — a literal label. Shorthand for `^\s*<label>\s*:?\s*(?<v>.+?)\s*$` on one line: `"anchor": "Rechnungsnummer"` reads `Rechnungsnummer: RE-2026-0042`.
- `pattern` — a regular expression. The value is the named group `v`, else group 1, else the whole match.

Options: `transform` (see below), `required` (true → the document is flagged in `missingRequired`), `occurrence` (`first` default | `last`), `scope` (`line` default: tested line by line; `text`: against the whole unit text with the `m` flag), `flags` (extra RegExp flags, e.g. `i`).

Patterns are compiled with the `u` flag. A pattern that is only valid without it (e.g. `\-` outside a character class) is compiled without `u` and reported in `warnings[]`.

### `transform`

| Name | Input → output |
|---|---|
| `text` (default) | trimmed string |
| `id` | all whitespace removed — for numbers the text layer split (`RE- 2026 -0042` → `RE-2026-0042`) |
| `number-de` | `1.500,00` → 1500 · `1,500.00` → 1500 · `-1.991,11` → -1991.11 · `12,5` → 12.5 |
| `date-de` | `14. Juli 2026`, `14.07.2026`, `2026-07-14` → `2026-07-14` |
| `period-de` | `01.07.2026 – 31.07.2026`, `1. Juli 2026 bis 31. Juli 2026`, `Juli 2026`, `07/2026`, `2026-07` → `{ start, end }`; one date → a one-day period; a dangling `–` / `bis` (the second date is on the next line) → `null` |
| `vat-id` | `DE 123 456 788` → `DE123456788` (shape-checked) |
| `iban` | spaces removed, upper-case, shape-checked |
| `address-de` | block lines → `{ name, street, postalCode, city, countryCode }` |
| `lines` | block lines as array |

### `blocks`

Lines *after* the line matching `start`, up to (excluding) the line matching `end` or `maxLines` (default 8). `transform`: `address-de`, `lines` (default) or `text`. A block whose `start` line is not found or that stays empty yields `null` and its name in `missing[]`; with `required: true` it is listed in `missingRequired` as well. Anchor blocks on a stable label (`Rechnungsempfänger:`), not on the date — templates move dates around.

### `items`

`line`: a pattern with named groups — `netAmount` (required), `description`, `quantity`, `unitPrice`, `taxRate`, `unit`. Every line that matches `line` and none of `exclude` becomes an item; `exclude` is where totals and headers go. `collectAs`: when no line matches, one collection item over the stated amount (`amountField` names a field, e.g. `subtotal`) — for documents whose attachment does not add up line by line. Items without a captured `unit` carry `unit: null` — **Assemble Invoice** fills in its *Defaults › Unit* (`C62`). A printed negative quantity stays negative.

### `taxLines`

`line`: a pattern with the named groups `taxRate` and `taxAmount` (required) and `netAmount` (optional) — the printed VAT breakdown (`+ USt. 19 % 389,50 EUR`, `USt 7 % auf 50,00 EUR 3,50 EUR`). Every matching line becomes an entry of `fields.taxBreakdown`, as printed; `exclude` works like in `items`. **Assemble Invoice** merges the entries per rate and builds `taxSummary` from them: the tax of a rate is base × rate (BR-S-09), never the sum of line taxes. A document with two rates needs its line items to name their rate (`taxRate` group in `items.line`) or a printed net base per rate — without either, `taxBreakdown[i].netAmount` lands in `missing[]` and Assemble says which row it cannot build. When no item line matches, `collectAs` emits one collection item per breakdown row that carries a net base, so the lines per rate exist (BR-S-08).

### `notes`

`lines`: every line matching the pattern is appended to `notes` (e.g. `Leistungszeitraum: …`, `Referenz: …`). Or `between: { start, end, maxLines }`. Notes reappear on the generated PDF and in the XML as free text.

## Output of Extract Fields

One item per document:

```json
{
  "documentsFound": 2,
  "document": { "index": 1, "pageRange": [1, 1], "type": "invoice" },
  "fields": { "invoiceNumber": "RE-2026-0042", "issueDate": "2026-07-14", "total": 2439.5, "items": [ … ], "taxBreakdown": [ { "taxRate": 19, "netAmount": null, "taxAmount": 389.5 } ], "servicePeriod": { "start": "2026-07-01", "end": "2026-07-31" }, "buyerAddress": { … }, "notes": "…", "documentType": "invoice" },
  "missing": [],
  "missingRequired": [],
  "warnings": []
}
```

## Field names Assemble Invoice understands

`invoiceNumber`, `issueDate`, `dueDate`, `deliveryDate`, `currency`, `orderNumber`, `contractNumber`, `projectNumber`, `buyerReference`, `sellerVatId`, `subtotal` (BT-106, the line sum), `taxableAmount` (BT-109, the base after an allowance), `taxRate`, `taxAmount`, `total`, `items[]`, `taxBreakdown[]`, `buyerAddress` (address object or lines), `notes`, `documentType`, `referencedInvoiceNumber` / `referencedInvoiceDate` (BT-25/26 — a credit note or correction without them gets a `PDF2INV_REFERENCE_MISSING` warning), `servicePeriod` (`{ start, end }` from `period-de`) or `servicePeriodStart` / `servicePeriodEnd`, `prepaidAmount` (BT-113, gross, sign ignored), `amountDue` (checked against gross − prepaid, not sent), `allowanceAmount` / `allowancePercentage` / `allowanceReason` (one document-level allowance on a single-rate document), `taxCategoryCode` / `taxExemptionReason` / `taxExemptionReasonCode` (for 0 % rows: `E`, `AE`, `K`, …; `AE` needs the buyer VAT ID). Anything else is carried along but ignored.

## Not in v0

Column coordinates, multi-column layouts, tables spanning pages, OCR. For Word/Excel-generated documents — labels and values on one line, one item per line — v0 is enough. Four bundled presets show the shape: `generic-invoice-de`, `generic-credit-note-de`, `generic-partial-invoice-de`, `generic-correction-de`.

## Regex safety

Patterns run inside the n8n worker. The node validates syntax at load time but cannot bound run time — avoid nested unbounded quantifiers (`(a+)+`) in your own rules.
