# Nanook tables for pdf2invoice

Equivalence-class tables (`@xhubio/nanook-table` 3.0.1) that drive `extractDocuments` /
`assembleInvoice` in-process. They stand **next to** jest: same code, but per field a register of
which class has a case — and a third outcome, **luecke**, for what the code cannot take or nobody
has decided yet.

| Sheet             | Layout             | Page object | What it varies                                                    |
| ----------------- | ------------------ | ----------- | ----------------------------------------------------------------- |
| `AssembleInvoice` | `<DECISION_TABLE>` | `assemble`  | the fields JSON piece by piece, Sekundärdaten as base state       |
| `ExtractFields`   | `<DECISION_TABLE>` | `extract`   | one printed line per field, in document order; the preset as base |
| `Belegart`        | `<MATRIX_TABLE>`   | `assemble`  | `documentType` (rows) × printed sign (columns), on top of `OK_1`  |

```
build/tabellen.mts       exceljs scaffold → tables/<Blatt>.xlsx + tables/<Blatt>.print.txt
build/modell.mts         the scaffold model (types)
build/matrix.mts         matrix sheet writer + print (proves its grid through the reader)
build/belegart.mts       definition of the matrix Belegart
build/extract-fields.mts definition of the sheet ExtractFields (AssembleInvoice: in tabellen.mts)
build/suites.mts         XLSX → nanook parse (+ calculate / matrix cross-check) + own readers → suites/<Blatt>.json
runner/                  suite contract (suite.ts, struktur.ts), directives, marks, matrix reader,
                         runner, adapter, effect vocabulary, cell grid + digest
nanook.test.ts           one `it` per case; suites-aktuell.test.ts: digest guard
matrix.test.ts           the matrix reader's guards against synthetic grids
```

```bash
pnpm nanook:tables                     # write new tables (an unchanged table is left alone)
pnpm nanook:tables -- --ueberschreiben # replace a table whose grid differs from the scaffold
pnpm nanook:suites                     # rebuild suites/*.json — deterministic, commit the result
pnpm nanook:check                      # tsc over build/ and runner/
pnpm test                              # jest, includes the nanook suites and the digest guard
```

## Cells of a decision table

| Cell (column D)                | Meaning                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `RE-2026-0100`                 | literal value (no `::` allowed in literals)                                              |
| `zahl::2050.01` · `bool::true` | number / boolean                                                                         |
| `gen::blank`                   | field absent (extract: line absent)                                                      |
| `marke::positionen19`          | object, array or text block from `runner/marken.ts`                                      |
| `offen:<grund>`                | gap: the case is `it.skip`ped with the reason, counted as luecke — tag `luecke` required |

Sekundärdaten (base state) carry **no** value — the class name is the value, mapped in
`runner/basiszustaende.ts`: `regelwerk` (a name from `PRESET_NAMES`, checked at build time),
`verkaeufer`, `kundentabelle`, `vorgabe`.

Markers: `x` chosen · `a` preferred (treated like `x`; the builder allows exactly one `x`/`a`
per field per case) · `e` fallback — in the effect section `e` means "must NOT happen"
(`<effekt>: nein`). Reaction rows: `angenommen` / `abgelehnt`.

### ExtractFields — a line per field

One FieldSubSection per **printed line**, in document order (Kopfzeile, Adressblock, Beleg-Label,
Datum, Bezugszeile, Bestellnummer, Leistungszeitraum, Positionen, Netto, USt, Gesamt, Fälligkeit,
USt-IdNr). A cell is the literal line (`Rechnungsdatum: 14. Juli 2026`), `gen::blank` when the
line is absent, or `marke::<name>` for a multi-line block. The adapter joins the resolved cells
in table order with `\n` into the one page `extractDocuments` reads; the preset comes from the
Sekundärdatum `regelwerk`. `accepted` = a document was found and `missingRequired` is empty.

## Matrix (`<MATRIX_TABLE>`)

Row = state, column = action, cell = what must come out of the pair. The gain is the holes: an
**empty cell throws** (nanook reads it as "not foreseen"; here it means "nobody looked").

Geometry, exactly nanook's ParserMatrix (`runner/matrix.ts`, cross-checked through nanook in the
build): `<MATRIX_TABLE>` in A1; the six meta labels `name shortName position execute generator
description` literally in B1:G1 (for the rows) and A2:A7 (for the columns); row 8 and column H
blank; the grid from I9 on; `<END>` **twice** — in row 1 after the last column and in column A
under the last row. A column's meta stands in rows 2–7 of its column, a row's meta in columns
B–G of its row. `execute` is `true` everywhere.

| Cell                                           | Meaning                                                                |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| `angenommen; typ::credit_note; warnung::keine` | reaction, then effects (vocabulary below; `: nein` negates one)        |
| `offen:<grund>`                                | undecided pair — a gap of the **expectation**; skipped with the reason |

`generator` (meta line): `ref::<Tabelle>::<Fall>` names the base state — the case of a decision
table (`tables/<Tabelle>.xlsx`, sheet of the same name), so a field added there reaches every cell;
`feld=wert; feld=wert` sets fields on top (any cell value, or a Sekundärdaten class). Exactly one
axis carries the `ref::` in every element (the setup axis), the other only assignments. Cases are
named `r<i>:c<j>` (nanook's identity), described as `<Zeile> × <Spalte>`; tags `valid`/`negative`
follow the reaction, an open cell is tagged `luecke` and carries a placeholder reaction.

## Effects (`Erwartete Wirkung` / matrix cell)

`typ::<documentType>` · `fehler::PDF2INV_<CODE>[@<feld>]` · `warnung::PDF2INV_<CODE>[@<feld>]` ·
`fehler::keine` · `warnung::keine` · `keine weiteren fehler` / `keine weiteren warnungen`
(closed world over the codes the case names) · `fehlt::<name>` · `pflicht fehlt::<name>` ·
`fehlt::keine` · `feld::<pfad>=<JSON-Literal|fehlt>` (roots: assemble `invoice.*`, `checks`;
extract `document.*`, `fields.*`, `missingRequired`). The build checks the shape
(`istBekannteWirkung`); an unknown effect at run time is a violation.

## Marks (`runner/marken.ts`)

| Mark                                                     | Value                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| `positionen19` · `positionen19negativ`                   | fields.items: 3 lines at 19 % → net 2.050,00 (negative: Storno layout) |
| `positionen19und7` · `positionenOhneSteuersatz`          | 1.000,00 (19 %) + 50,00 (7 %), with / without a line rate              |
| `steuerzeile19` · `steuerzeile19negativ`                 | fields.taxBreakdown: one VAT line 389,50 without net base              |
| `steuerzeilen19und7`                                     | two VAT lines with net bases                                           |
| `adresseBeispielKunde`                                   | structured address (assemble)                                          |
| `zeitraumJuli` · `zeitraumNurStart` · `zeitraumVerkehrt` | servicePeriod pair / start only / reversed                             |
| `adresseMitLand` · `adresseOhneLand`                     | printed address block (extract), with / without `Deutschland`          |
| `positionenMengeMalPreis` · `positionenNurBetrag`        | printed item lines with `10 x 150,00` / amount only                    |
| `positionenZweiSaetze`                                   | printed lines naming the rate after the amount                         |
| `ustZeilenBeide`                                         | `+ USt. 19 % 190,00 EUR` and `+ USt. 7 % 3,50 EUR`                     |

## Tags

`valid` / `negative` (exactly one) · `luecke` (with an `offen:` cell) · `defekt`: a known defect —
the case must be red; green with the tag fails ("repariert — Tag entfernen"). A defect is only
entered after the intended behaviour is confirmed; until then it is reported, not encoded.

## Rules

- **Suites are never written by hand.** `suites/*.json` is generated; CI rebuilds it and fails
  on a diff. `origin.tableDigest` binds a suite to the cell grid of its sheet.
- **The scaffold is the source of a table.** A hand-edited table is a documented event: note it
  here, and from then on run `pnpm nanook:tables` without `--ueberschreiben` (the scaffold refuses
  to replace a table whose grid differs). To return to the scaffold: `--ueberschreiben`.
- No customer data: `Musterfirma GmbH` / `Beispiel Kunde AG` only — the `.print.txt` makes the
  tables greppable.
