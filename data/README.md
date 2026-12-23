# data/

This folder holds the owner's **private** files: exported Google Sheets, bank and card
statements, sample SMS and similar inputs used by import scripts and parser tests.

- **Nothing in this folder is ever committed**, uploaded, published or pasted into another
  service. `.gitignore` excludes everything here except this README.
- Tests that use these files read them from `data/` and are **skipped** when the files are
  absent. Committed test fixtures must be synthetic or fully masked.

Expected layout (created as phases need it):

| Path | What | Phase |
|---|---|---|
| `data/import/` | Cash sheet, expense app export and portfolio sheet as `.xlsx`; the history import's `import-config.json`, generated SQL and reports | 5, 7 |
| `data/samples/sms/` | 3–5 sample SMS per bank and card | 9 |
| `data/Statements/` | Recent statements per bank and card, as the Excel file (`.xls`, `.xlsx`) the bank gives | 11–12 |
| `data/logos/` | Original bank and fund-house logo images; `pnpm --filter @mm/web logos` makes the small copies the app bundles | U3 |
