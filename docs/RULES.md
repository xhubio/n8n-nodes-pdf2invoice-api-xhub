# Rule sets (DSL v0)

A rule set is a JSON document that tells **Extract Fields** where the values of one document layout sit and how to read them. One rule set per layout (per Word/Excel template). Rule sets are data, not code: a new customer or department means a new JSON, not a new Code node.

**Contract:** a rule that does not match yields `null` — never a guess — and the field name lands in `missing[]`. Required fields and blocks that are missing are listed first (`missingRequired` in the node output).

## Where the text comes from

The node reads the text that n8n's core node **Extract from File** (operation *PDF*, **Join Pages off**) produces — one string per page. Run **Normalize Text** first: it repairs hyphenation, collapses spaces and flags scans without a text layer. Patterns are written against *that* text, line by line. pdf.js groups lines differently from `pdftotext`; when writing rules, look at the actual node output (enable *Include Unit Text* in Extract Fields).

## Presets

`generic-invoice-de` and `generic-credit-note-de` read typical Word/Excel documents with **German or English labels** (`Rechnungsnummer` / `Invoice No.`, `Rechnungsempfänger` / `Bill to`, `Nettobetrag` / `Net total`, `USt` / `VAT`, …) and **German number and date formats** (`1.500,00 EUR`, `14.07.2026`, `14. Juli 2026`). Copy a preset into *Custom Rules (JSON)* to adapt it to a layout.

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

`creditNote` / `invoice`: line patterns; a unit matching `invoice` is an invoice, else one matching `creditNote` is a credit note, else `default`. The result lands in `document.type` and `fields.documentType`. **Assemble Invoice** turns a credit note into `type: "credit_note"` with positive amounts (EN 16931 / BR-27).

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
| `vat-id` | `DE 123 456 788` → `DE123456788` (shape-checked) |
| `iban` | spaces removed, upper-case, shape-checked |
| `address-de` | block lines → `{ name, street, postalCode, city, countryCode }` |
| `lines` | block lines as array |

### `blocks`

Lines *after* the line matching `start`, up to (excluding) the line matching `end` or `maxLines` (default 8). `transform`: `address-de`, `lines` (default) or `text`. A block whose `start` line is not found or that stays empty yields `null` and its name in `missing[]`; with `required: true` it is listed in `missingRequired` as well. Anchor blocks on a stable label (`Rechnungsempfänger:`), not on the date — templates move dates around.

### `items`

`line`: a pattern with named groups — `netAmount` (required), `description`, `quantity`, `unitPrice`, `taxRate`, `unit`. Every line that matches `line` and none of `exclude` becomes an item; `exclude` is where totals and headers go. `collectAs`: when no line matches, one collection item over the stated amount (`amountField` names a field, e.g. `subtotal`) — for documents whose attachment does not add up line by line. Items without a captured `unit` carry `unit: null` — **Assemble Invoice** fills in its *Defaults › Unit* (`C62`).

### `notes`

`lines`: every line matching the pattern is appended to `notes` (e.g. `Leistungszeitraum: …`, `Referenz: …`). Or `between: { start, end, maxLines }`. Notes reappear on the generated PDF and in the XML as free text.

## Output of Extract Fields

One item per document:

```json
{
  "documentsFound": 2,
  "document": { "index": 1, "pageRange": [1, 1], "type": "invoice" },
  "fields": { "invoiceNumber": "RE-2026-0042", "issueDate": "2026-07-14", "total": 2439.5, "items": [ … ], "buyerAddress": { … }, "notes": "…", "documentType": "invoice" },
  "missing": [],
  "missingRequired": [],
  "warnings": []
}
```

## Field names Assemble Invoice understands

`invoiceNumber`, `issueDate`, `dueDate`, `currency`, `orderNumber`, `buyerReference`, `sellerVatId`, `subtotal`, `taxRate`, `taxAmount`, `total`, `items[]`, `buyerAddress` (address object or lines), `notes`, `documentType`. Anything else is carried along but ignored.

## Not in v0

Column coordinates, multi-column layouts, tables spanning pages, OCR. For Word/Excel-generated documents — labels and values on one line, one item per line — v0 is enough. Two bundled presets show the shape: `generic-invoice-de`, `generic-credit-note-de`.

## Regex safety

Patterns run inside the n8n worker. The node validates syntax at load time but cannot bound run time — avoid nested unbounded quantifiers (`(a+)+`) in your own rules.
