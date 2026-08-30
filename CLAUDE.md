# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

`n8n-nodes-pdf2invoice-api-xhub` — an n8n community node (**PDF → Invoice (xhub)**, `pdf2InvoiceXhub`) that turns the text of legacy PDF invoices into EN 16931 invoice data. Five operations, all local: Normalize Text, Extract Fields (rule-set DSL v0), Assemble Invoice (checks `PDF2INV_*`), Fingerprint (API-compatible `payloadHash`), Check Duplicate. Validate/Generate live in the sibling package `n8n-nodes-invoice-api-xhub` (same layout; this repo was scaffolded from it).

## Layout

```
index.ts                          exports the node
nodes/Pdf2Invoice/
  Pdf2InvoiceXhub.node.ts         description + operation switch (flat `operation` list, alphabetically sorted)
  Pdf2InvoiceXhub.node.json       codex (categories, aliases, docs URLs)
  pdf2Invoice.svg                 icon
  actions/<op>.operation.ts       each exports `description: INodeProperties[]` and `execute(this, items)`
shared/                           logic, framework-free — testable without n8n
  normalize.ts · rules.ts · transforms-de.ts · extract.ts · assemble.ts · checks.ts · hash.ts · filename.ts · duplicate.ts · params.ts
  presets/*.json                  bundled rule sets (anonymised example layouts)
test/                             jest; helpers/mockExecuteFunctions.ts, fixtures/texts.ts, fixtures/hash-parity.json
docs/                             RULES.md (DSL), OPERATIONS.md, RELEASING.md
```

## Commands

```bash
pnpm build && pnpm lint && pnpm test   # the release gate; all three must be green before a push
pnpm format                           # prettier (tabs, single quotes, width 100)
pnpm release                          # scripts/release.sh → GitHub Release → publish.yml (npm, OIDC)
```

## Rules

- 🔴 **No runtime dependencies.** `package.json#dependencies` stays empty (n8n verification / Cloud). Node built-ins only (`node:crypto`). PDF text comes from n8n's core *Extract from File* node, never from a bundled PDF library.
- 🔴 **No customer data.** Presets, fixtures, docs and tests use `Musterfirma GmbH` / `Beispiel Kunde AG`. No real templates, regexes of real customers, IBANs or names. `grep -ri -E "sirius|nova|curris"` must stay empty.
- 🔴 **Hash parity.** `shared/hash.ts` must produce the same hex as `calculatePayloadHash()` in invoice-api.xhub (`saas-readme/repo/packages/backend/invoice-backend/src/plugin-invoice-outbound/services/hash.service.ts`). `test/fixtures/hash-parity.json` pins reference values generated with the backend; regenerate it there when the backend changes.
- **Contract of extraction:** a rule that does not match yields `null` and the name in `missing[]`. Never guess, never default a date to "today".
- **Lint is the n8n plugin** (`eslint-plugin-n8n-nodes-base`): Title Case display names, descriptions end with a period, boolean descriptions start with "Whether", option lists sorted by name, file name `<NodeName>.node.ts` must match the node name.
- Operations follow the sibling package: `description` + `execute`, `continueOnFail` → `{ success:false, error }` item, `pairedItem` on every output.
- Keep `docs/RULES.md` in step with `shared/rules.ts` — the DSL is the public contract.
