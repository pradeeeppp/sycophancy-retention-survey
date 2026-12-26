# Open items that only the authors can supply

[← Back to the reading list](../README.md)

The manuscript (*Agreeing for the Right Reasons*, 76 studies, 41 coded) describes material that this repository does not yet hold. The items below cannot be reconstructed from the repository, from the manuscript's tables, or from the published papers without inventing data, so they are left open here rather than filled in. Tick an item only when the material itself is committed.

The [November 2026 screening files](survey-search.md) are historical snapshots and do not answer any of these items.

## Coding

- [ ] Original coding sheet for the 41 coded studies. [`coding/coding-sheet.csv`](../coding/coding-sheet.csv) is empty; see [`coding/README.md`](../coding/README.md). Keep the original file in `coding/source/` and convert it without altering any value.
- [ ] Evidence for the manuscript's statement that a second person coded the studies (Section 5.4).
- [ ] Agreement results for the categories, and separately for a sample of the extracted numbers.
- [ ] The 85% cut-off count, which the manuscript source marks as a to-do to recompute from the coding sheet (now between 11 and 13 by the manuscript's own note). `scripts/check-coding-sheet.py` reports it once the sheet is complete.

### Table 1 numbers that conflict with the final codes

[`final-codes.csv`](../final-codes.csv) settles the labels and input forms, but not the numbers. These need re-extraction from the papers, or a correction to the code:

- [ ] The final main-outcome band disagrees with the printed count: Xie et al. 2024a (57/76, coded 80% or more), Feng et al. 2026 (20/24, coded 50% to 79%), Cheng et al. 2026a (14/24, coded 80% or more), Wang and Yang 2026 (0/3, coded 80% or more), Ung et al. 2022 (2/3, coded 80% or more).
- [ ] The final better direction disagrees with the printed outcome: Ranaldi and Pucci 2026 (accuracy, coded lower), Chen et al. 2025 (accuracy, coded closer to zero), Cheng et al. 2026a (false premises corrected, coded it depends), Gupta et al. 2026 (cued wrong answers, coded higher), Lai and Huang 2026 (false text followed, coded higher), Pitre et al. 2025 (accuracy, coded lower). The coded outcome may differ from the printed one.
- [ ] Feng et al. 2026 and Zhu et al. 2025 have a scored main outcome but an overall code of "can't be scored". Confirm that this is intended.

## Search and selection

- [ ] Final search dates and the sources searched.
- [ ] Number of records found, screened, read in full, and excluded with reasons, ending at 76.
- [ ] Confirmation that all included studies were read in full, and by whom.

## Studies missing from the corpus

- [ ] A decision, with reasons, on these studies missing from the corpus. They have not been added to [`docs/data/corpus.csv`](../docs/data/corpus.csv) or to the reading list.
  - Rimsky et al. 2024, https://aclanthology.org/2024.acl-long.828/ (cited in the manuscript, but not in the corpus)
  - Xu et al. 2024, https://aclanthology.org/2024.acl-long.858/ (source of the FARM benchmark in Table 5)
  - RRV et al. 2024, https://aclanthology.org/2024.findings-acl.755/

## Study notes

- [ ] Baek et al. 2026: the [study note](../literature/selected-papers.md#training-mechanisms-and-representations) is based on the publisher abstract only; the full text has not been extracted for this repository.
