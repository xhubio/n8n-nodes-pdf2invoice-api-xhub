# Operations

All five operations run locally in n8n. No credentials, no network. Validate and Generate are done by [`n8n-nodes-invoice-api-xhub`](https://www.npmjs.com/package/n8n-nodes-invoice-api-xhub).

```
Extract from File (PDF) → Normalize Text → Extract Fields → Assemble Invoice → invoice-api.xhub: Validate → IF ok
   → Fingerprint → Read log → Check Duplicate → IF new → invoice-api.xhub: Generate → store / send / log
```

## Normalize Text

| Parameter | Default | |
|---|---|---|
| Text | `={{ $json.text }}` | String or one string per page (Extract from File, *Join Pages* off) |
| Options › Page Count | 0 | `numpages` of the Extract node; 0 = number of page texts |
| Options › PDF Info / PDF Metadata | `={{ $json.info }}` / `={{ $json.metadata }}` | For `meta` (creator, producer, createdAt) |
| Options › Scan Threshold | 100 | characters per page below which the PDF is a likely scan |
| Options › Include Input Fields | true | |

Output: `text` (cleaned pages, array), `pages[{index,text,chars}]`, `stats{pages,characters,charsPerPage,isLikelyScanned}`, `meta{creator,producer,createdAt,title}`. Binary is passed through.

## Extract Fields

| Parameter | Default | |
|---|---|---|
| Pages | `={{ $json.text }}` | String, array of strings or `[{ text }]` |
| Rules | Generic Invoice (DE) | Preset or **Custom Rules (JSON)** — see [RULES.md](RULES.md). The *Rules* selector itself cannot be an expression (n8n passes expressions on option parameters through unresolved); to switch rule sets per item, choose *Custom Rules (JSON)* and put the expression (e.g. `{{ $json.department.rules }}`) into the JSON field — every distinct rule set is compiled once per run |
| Options › Likely Scanned | false | Set to `={{ $json.stats.isLikelyScanned }}`: a scan fails with a clear message |
| Options › When No Document Is Found | Emit Empty Item (`item`) | or Skip Item (`skip`) / Throw Error (`error`) — the value names are what you see in expressions |
| Options › Include Unit Text | false | Adds `unitText` for debugging rules |
| Options › Include Input Fields | false | |

Output: **one item per document** — `documentsFound`, `document{index,pageRange,type}`, `fields`, `missing[]`, `missingRequired[]`, `warnings[]`. The empty item of *Emit Empty Item* carries the same keys (`documentsFound: 0`, `document: null`).

## Assemble Invoice

| Parameter | Default | |
|---|---|---|
| Fields | `={{ $json.fields }}` | |
| Document Type | Auto | from `fields.documentType`, else sign of the total |
| Seller | — | `{ name, street, postalCode, city, countryCode, vatId, email, contact{name,phone,email}, bankAccount{iban,bic,bankName} }` |
| Buyer From | Customer Table | or Buyer Object |
| Customer Table | — | `{ "<buyer name lower-case>": { name, email, leitwegId, street, … } }` |
| Defaults | | currency EUR, taxRate 19, unit C62, dueDays 0, payment-terms texts, requireBuyerReference true, tolerance 0.02 |
| Options › Fail on Errors | false | |

Output: `ok`, `invoice` (the object for Validate/Generate), `checks[{code,severity,message,field}]`, `errorCount`, `warningCount`, `documentType`, `customerFound`, `buyerKey`, `recipient`.

Checks (`severity: error` unless noted):

| Code | When |
|---|---|
| `PDF2INV_MISSING_FIELD` | document number or date missing/unreadable |
| `PDF2INV_TOTALS_MISMATCH` | line items ≠ net, or net + VAT ≠ gross (beyond tolerance) |
| `PDF2INV_TAX_MISMATCH` | stated VAT does not fit the rate |
| `PDF2INV_SELLER_INCOMPLETE` | address, VAT ID, bank account (BR-DE-1) or contact (BR-DE-2) missing |
| `PDF2INV_SELLER_VATID_MISMATCH` | the document carries another VAT ID than the seller — wrong mailbox/department |
| `PDF2INV_BUYER_UNKNOWN` | buyer name not in the customer table |
| `PDF2INV_BUYER_ADDRESS_INCOMPLETE` | no name / street / postal code / city |
| `PDF2INV_BUYER_REFERENCE_MISSING` | no Leitweg-ID / buyer reference (BT-10, BR-DE-15) |
| `PDF2INV_DOCUMENT_TYPE_AMBIGUOUS` (warning) | invoice with negative total, treated as credit note |
| `PDF2INV_DEFAULT_APPLIED` (warning) | due date or tax summary defaulted |

What Assemble does with the numbers: recomputes net from items, VAT from the rate, gross from net + VAT; credit notes get positive amounts and `type: "credit_note"` (BR-27); `paymentTerms.description` is never empty (PEPPOL-EN16931-R008); `paymentMethods[]` accompanies `bankAccount` (BR-DE-1).

## Fingerprint

| Parameter | Default | |
|---|---|---|
| Invoice | `={{ $json.invoice }}` | |
| Format | zugferd | for the file name and extension |
| Options › Extension | Auto | pdf for ZUGFeRD/Factur-X/PDF, xml otherwise, or from *MIME Type* |
| Options › Short Hash Length | 8 | |

Output: `payloadHash` (SHA-256 over the canonical JSON — **equals the `payloadHash` the API returns**), `shortHash`, `fileName` (`2026-07-14_RE-2026-0042_zugferd_02448127.pdf`), `extension`, `format`.

## Check Duplicate

| Parameter | Default | |
|---|---|---|
| Payload Hash | `={{ $json.payloadHash }}` | the full `payloadHash` or the `shortHash` (at least 8 hex characters) |
| Log From | Binary Property (`data`) | a JSON-Lines file read with *Read/Write Files from Disk*; missing = empty log |
| | Text | the log as text |
| Options | `hashField` payloadHash, `fallbackHashField` fingerprint, `statusField` status, `okValues` ok,generated,sent | a log line matches when either field holds the full hash or its short form |

Output: `duplicate`, `previous` (the matching log line), `logFound`, `logEntries`.
