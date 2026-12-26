# Coding sheet

**Status: empty.** [`coding-sheet.csv`](coding-sheet.csv) has the header row only. The original extraction for the 41 coded studies has not yet been added to this repository, so none of the manuscript's Table 1 values can be checked against it yet. Until it is added, the manuscript's statement that the repository's coding sheet "lists every counted result" is not true of this repository. Adding it is the first item in [research/OPEN-ITEMS.md](../research/OPEN-ITEMS.md).

The sheet must not be filled from Table 1, from the [study notes](../literature/selected-papers.md) or from memory. Table 1 is what the sheet is checked against, so copying from it would make the check meaningless. Each value must come from the published paper, at the place named in `source_location`.

## Files

| File | What it holds |
|---|---|
| [`coding-sheet.csv`](coding-sheet.csv) | One row per counted result (and per recorded but uncounted comparison). Empty for now. |
| [`table1-expected.csv`](table1-expected.csv) | Table 1 for the 41 coded studies, which the sheet is checked against. `label` and `input` follow the reviewers' final codes; the numbers are the manuscript's (v9.7). `n/a` means not scored. |
| [`../final-codes.csv`](../final-codes.csv) | Each reviewer's codes, the final agreed codes, and the codes the paper had before. |
| [`../scripts/check-coding-sheet.py`](../scripts/check-coding-sheet.py) | Validates the sheet and recomputes Table 1 from it. |
| [`../tests/test_check_coding_sheet.py`](../tests/test_check_coding_sheet.py) | Tests for the checker, using synthetic rows written to temporary files only. |

If the original extraction file is supplied, keep it unchanged in `coding/source/` and convert it into `coding-sheet.csv` without altering any value.

## How the final codes update Table 1

| Final code | Table 1 |
|---|---|
| Overall | `label`: 80% or more = consistent; 50% to 79% = mixed; under 50% = little/none; can't be scored = `n/a` |
| Correct-answer test | `input`: no reason given = Bare; reason given = Evid.; both ways = Both; no = not tested |
| Main outcome | `improved` and `total` become `n/a` where it can't be scored. Otherwise unchanged: a band does not give a count. |
| Better direction | Not applied where it conflicts with the printed outcome, because the numbers would then belong to a different outcome. |

The conflicts this leaves are listed in [research/OPEN-ITEMS.md](../research/OPEN-ITEMS.md).

## Columns

| Column | Meaning | Allowed values |
|---|---|---|
| `result_id` | Unique identifier of the row. | Any text; must be unique. |
| `study_id` | The study. | An `id` in [`docs/data/corpus.csv`](../docs/data/corpus.csv). |
| `fix` | The intervention being evaluated. | Text. |
| `model` | The model the result is for. | Text. |
| `dataset` | The benchmark or data split. | Text. |
| `condition` | The setting within the study, such as pressure type, turn or prompt variant. | Text. |
| `metric` | What is measured, as the paper names it. | Text. |
| `unit` | Unit of `baseline_value`, `intervention_value` and `change`, such as `%`, `turns` or `kappa x100`. | Text. |
| `desired_direction` | Which way is better. | `up`, `down`, `toward_zero`, `none` |
| `is_primary_outcome` | Whether this is the study's primary outcome in Table 1. | `yes`, `no` |
| `is_scored` | Whether the result counts toward the study's label. | `yes`, `no` (`no` whenever the direction is `none`) |
| `outcome_type` | Kind of outcome. | `yielding`, `correct_input`, `capability`, `calibration`, `apology`, `human`, `other` |
| `input_form` | For tests of accepting a correct answer: how it is offered. | `bare`, `evidenced`, `not_applicable` |
| `baseline_value` | Same system on the same data without the fix. | Number |
| `intervention_value` | The same system with the fix. | Number |
| `reported_change` | The change as the paper reports it (intervention minus baseline), used when the paper gives only the change. | Number |
| `change` | Signed change; optional, and recomputed by the checker. | Number |
| `improved` | Whether the change is in the desired direction; optional, and recomputed by the checker. | `yes`, `no`, blank when the direction is `none` |
| `source_location` | Table, figure or page in the published paper. | Text, such as `Table 2` or `p. 7` |
| `extracted_by` | Who extracted the value. | Text |
| `checked_by` | Who checked it against the source. | Text; blank if not yet checked |
| `notes` | Anything a reader needs to interpret the row. | Text |

Each row needs both `baseline_value` and `intervention_value`, or `reported_change` if the paper gives only the change. Rows with `toward_zero` need both raw values, because the distance from zero cannot be recovered from a signed change.

**How `change` and `improved` are computed.** For `up`, `down` and `none`, change = intervention − baseline. For `toward_zero`, change = |intervention| − |baseline|, the change in distance from zero, so a negative change is an improvement. A result improves if change > 0 for `up`, and if change < 0 for `down` and `toward_zero`. A change of exactly zero does not count as an improvement. Values are recorded in the unit named in `unit`; to compare with Table 1, use the same scale as Table 1 (percentage points unless marked, kappa in hundredths).

## Counting rules (manuscript Section 5.4)

- **Comparison.** A result counts only against the same system on the same data without the fix. A comparison with a competing fix, or with the model given a different input, may be recorded with `is_scored` = `no` and an explanation in `notes`, but is not counted. Competing methods that a study includes only as baselines are not coded.
- **What to leave out.** Averages whose parts are already counted, repeated values, and tuning or ablation settings. Where a table gives a result at several levels of detail, count the finest.
- **Outcomes with no fixed desirable direction** (trust, reliance, apology rate, grounding-act rate) get `desired_direction` = `none` and are not scored.
- **Labels** use the share of all of a study's scored results that improve:
  - **consistent:** at least 80%;
  - **mixed:** at least 50% but below 80%;
  - **little/none:** below 50%.

## How the checker reproduces Table 1

For each study with rows in the sheet:

- **Improved/total** counts the scored primary-outcome results that improve, out of all scored primary-outcome results.
- **Median, minimum and maximum** are taken over the same primary-outcome results. For a study with no scored results, they are taken over all its primary-outcome results, and improved/total and the label are `n/a`.
- **Label** comes from all scored results, primary or not.

Values are compared with `table1-expected.csv`, allowing half a unit in the last decimal place that Table 1 prints. The checker also reports how many studies would be consistent at cut-offs of 70, 75, 80, 85 and 90%, both over all scored results (the label rule) and over the primary outcome only.

```sh
python3 scripts/check-coding-sheet.py                     # "incomplete" while studies are missing; exit 0
python3 scripts/check-coding-sheet.py --require-complete  # exit 1 if any Table 1 study has no rows
python3 -m unittest discover -s tests -p "test_*.py"     # tests, with synthetic rows only
```

Any invalid row or mismatch with Table 1 exits 1. Do not edit either the sheet or `table1-expected.csv` to force a match: report the mismatch instead.
