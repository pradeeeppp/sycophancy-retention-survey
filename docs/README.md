# Review Desk

A dependency-free, local-first review app for **two human reviewers and 76 studies**.

**Open:** https://pradeeeppp.github.io/sycophancy-retention-survey/

## Start here

1. Both reviewers read the [protocol](protocol.md) and the app's Codebook tab.
2. Use separate devices/browser profiles. Agree who is A and B.
3. Classify every paper independently, using the full-text links and source notes.
4. Export JSON backups regularly; autosave is browser-local, not cloud sync.
5. Finalize both sets. Exchange `FINAL.json` files.
6. Load both on Agreement to get pre-reconciliation agreement, κ, contingency tables, and a generated Overleaf paragraph.
7. Record consensus for differing papers. Export the separate consensus dataset and workspace backup.

**No human ratings are pre-filled or simulated.** The app does not automatically upload ratings. The public link hosts the software, manifest and codebook; publish completed reviewer-approved data separately.

## Corpus and coding

- [76-study manifest JSON](data/corpus.json) / [CSV](data/corpus.csv).
- [Machine-readable codebook](data/codebook.json).
- [Methods template in future tense](manuscript-template.tex).
- [Complete protocol, equations, missing-data and calibration rules](protocol.md).

The manifest follows the **76-study supplied manuscript**, not the older 72-study reading list or other repository screening inventories. The four supplemental studies and source commit are documented in the protocol. Existing category assignments are not loaded as suggestions.

## Local use

From the repository root, with Python 3:

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

Then open http://127.0.0.1:8765/. Use an HTTP server, not a `file://` double-click: the app loads ES modules and JSON. The app needs no package manager, API keys, database, or remote scripts/fonts.

Moving from localhost to the hosted app creates a different browser-storage workspace. Export a JSON backup and restore it at the new address.

## Reproduce agreement without the browser

Node 22+, standard library only:

```sh
node scripts/analyze-review.mjs reviewer-A-FINAL.json reviewer-B-FINAL.json outputs
```

This validates both files and writes JSON, Markdown, LaTeX, summary CSV and contingency CSV results. It shares the same `core.mjs` statistics implementation as the app. Original reviewer files are never modified. The CLI output describes pre-reconciliation statistics; use the comparison workspace for consensus records.

## Tests

```sh
python scripts/build-review-corpus.py
node --test tests/review-core.test.mjs
```

Tests use explicitly **synthetic, in-memory fixtures**, never shipped as real ratings. They cover known κ values, constant/missing cases, multilabel handling, paired bootstrap reproducibility, calibration exclusion, version/identity/import checks, and preservation of independent data during reconciliation.

`scripts/build-review-corpus.py` reproduces metadata from the repository reading list and the explicit manuscript membership list. It fails if the 72-entry source inventory changes. Review a source change rather than silently altering a frozen coding round. Increment the corpus/codebook IDs when membership/definitions change.

## Files and persistence

- `index.html`, `styles.css`, `app.js`: responsive, keyboard-accessible interface.
- `core.mjs`: pure validation, statistics and export functions.
- `data/`: neutral, frozen bibliographic manifest and coding rules.
- `localStorage["agreeing-review-desk-v1"]`: one reviewer workspace plus comparison workspace in this browser.
- JSON backups: resumable; CSV exports: inspection/spreadsheets, not round-trip import.
- Finalized exports contain reviewer names/initials, assistance/exposure disclosures, notes, completion history and timestamps. Review and de-identify before public release.
- A separate browser tab changing storage pauses editing to avoid overwriting newer work.
- Finalized records are read-only in the UI. This is an independent-review workflow, not a secure identity/authentication system.

## Publishing and citation

GitHub Pages publishes the `/docs` directory directly from `main`; there is no build step. The codebook, manifest and app are served as static assets; review data stays in each reviewer's browser. The separate validation workflow checks that `corpus.json`/`corpus.csv` match the frozen membership and runs the statistics/export tests.

Use the live app URL for navigation and a **frozen release** for reproducibility:

```tex
\url{https://pradeeeppp.github.io/sycophancy-retention-survey/}
```

After the real coding round, archive the actual codebook, independent ratings, agreement output and reconciliation log in a versioned release. An archival DOI can additionally be obtained by depositing that release. The software release does not imply that human review has been completed.

## License

The repository's MIT license covers the software. Linked publications retain their own licenses. Only source links and bibliographic metadata are included; no publisher PDFs are redistributed by this app.
