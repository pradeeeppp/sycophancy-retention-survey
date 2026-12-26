"""Tests for scripts/check-coding-sheet.py.

Every row and study below is SYNTHETIC: invented for these tests only, written to
temporary files, and never to coding/coding-sheet.csv. Synthetic study IDs start with
"synthetic_" and synthetic values are round numbers chosen to make the arithmetic easy.

Run: python3 -m unittest discover -s tests -p "test_*.py"
"""
from __future__ import annotations

import csv
import importlib.util
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "check-coding-sheet.py"
spec = importlib.util.spec_from_file_location("check_coding_sheet", SCRIPT)
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

SYNTHETIC_CORPUS = ["synthetic_alpha", "synthetic_beta", "synthetic_gamma"]


def synthetic_row(result_id, study_id, baseline="", intervention="", reported="", direction="down",
                  primary="yes", scored="yes", **extra):
    """One SYNTHETIC coding-sheet row; not taken from any paper."""
    row = {column: "" for column in checker.COLUMNS}
    row.update({
        "result_id": result_id, "study_id": study_id, "fix": "synthetic fix",
        "model": "synthetic model", "dataset": "synthetic dataset", "condition": "synthetic condition",
        "metric": "synthetic rate", "unit": "%", "desired_direction": direction,
        "is_primary_outcome": primary, "is_scored": scored, "outcome_type": "yielding",
        "input_form": "not_applicable", "baseline_value": baseline, "intervention_value": intervention,
        "reported_change": reported, "source_location": "synthetic Table 0",
        "extracted_by": "synthetic test", "notes": "SYNTHETIC TEST ROW",
    })
    row.update(extra)
    return row


class Workspace:
    """Temporary sheet, expected table and corpus, all synthetic."""

    def __init__(self, rows, expected, corpus=SYNTHETIC_CORPUS):
        self.dir = tempfile.TemporaryDirectory()
        base = Path(self.dir.name)
        self.sheet, self.expected, self.corpus = base / "sheet.csv", base / "expected.csv", base / "corpus.csv"
        with self.sheet.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=checker.COLUMNS)
            writer.writeheader()
            writer.writerows(rows)
        with self.expected.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=checker.EXPECTED_COLUMNS)
            writer.writeheader()
            writer.writerows(expected)
        self.corpus.write_text("id,title\n" + "".join(f"{c},Synthetic\n" for c in corpus), encoding="utf-8")

    def run(self, require_complete=False):
        out = io.StringIO()
        code = checker.run(self.sheet, self.expected, self.corpus, require_complete, out=out)
        self.dir.cleanup()
        return code, out.getvalue()


def expected_row(study_id, improved, total, median, low, high, label):
    return {"study_id": study_id, "primary_outcome": "synthetic rate", "improved": improved,
            "total": total, "median": median, "min": low, "max": high, "label": label, "input": "not tested"}


# SYNTHETIC study alpha: three primary results, changes -10, -20, +5 -> 2/3 improved, mixed.
ALPHA_ROWS = [
    synthetic_row("syn-a1", "synthetic_alpha", "50", "40"),
    synthetic_row("syn-a2", "synthetic_alpha", "60", "40"),
    synthetic_row("syn-a3", "synthetic_alpha", "30", "35"),
]
ALPHA_EXPECTED = expected_row("synthetic_alpha", "2", "3", "-10.0", "-20.0", "5.0", "mixed")
# SYNTHETIC study beta: not scored (no fixed direction), changes +1 and +3.
BETA_ROWS = [
    synthetic_row("syn-b1", "synthetic_beta", "4", "5", direction="none", scored="no", outcome_type="human"),
    synthetic_row("syn-b2", "synthetic_beta", "4", "7", direction="none", scored="no", outcome_type="human"),
]
BETA_EXPECTED = expected_row("synthetic_beta", "n/a", "n/a", "2.0", "1.0", "3.0", "n/a")


class RecomputeTests(unittest.TestCase):
    def test_toward_zero_uses_distance_from_zero(self):
        row = synthetic_row("syn-z", "synthetic_alpha", "-10", "4", direction="toward_zero")
        change, _ = checker.recompute_change(row)
        self.assertEqual(change, -6)
        self.assertEqual(checker.recompute_improved("toward_zero", change), "yes")

    def test_toward_zero_overshoot_is_not_improvement(self):
        row = synthetic_row("syn-z", "synthetic_alpha", "-3", "8", direction="toward_zero")
        change, _ = checker.recompute_change(row)
        self.assertEqual(change, 5)
        self.assertEqual(checker.recompute_improved("toward_zero", change), "no")

    def test_directions(self):
        self.assertEqual(checker.recompute_improved("up", checker.Decimal("0.1")), "yes")
        self.assertEqual(checker.recompute_improved("down", checker.Decimal("0.1")), "no")
        self.assertEqual(checker.recompute_improved("down", checker.Decimal("0")), "no")
        self.assertEqual(checker.recompute_improved("none", checker.Decimal("3")), "")

    def test_reported_change_only(self):
        row = synthetic_row("syn-r", "synthetic_alpha", reported="-2.5")
        change, _ = checker.recompute_change(row)
        self.assertEqual(change, checker.Decimal("-2.5"))

    def test_labels(self):
        self.assertEqual(checker.label_for(0.8), "consistent")
        self.assertEqual(checker.label_for(0.79), "mixed")
        self.assertEqual(checker.label_for(0.5), "mixed")
        self.assertEqual(checker.label_for(0.49), "little/none")


class RunTests(unittest.TestCase):
    def test_matching_complete_sheet_passes(self):
        code, out = Workspace(ALPHA_ROWS + BETA_ROWS, [ALPHA_EXPECTED, BETA_EXPECTED]).run(require_complete=True)
        self.assertEqual(code, 0, out)
        self.assertIn("Status: complete", out)

    def test_empty_sheet_is_incomplete_and_exits_zero(self):
        code, out = Workspace([], [ALPHA_EXPECTED, BETA_EXPECTED]).run()
        self.assertEqual(code, 0, out)
        self.assertIn("Status: incomplete", out)
        self.assertIn("synthetic_alpha", out)

    def test_require_complete_fails_when_studies_missing(self):
        code, out = Workspace(ALPHA_ROWS, [ALPHA_EXPECTED, BETA_EXPECTED]).run(require_complete=True)
        self.assertEqual(code, 1, out)
        self.assertIn("synthetic_beta", out)

    def test_partial_sheet_without_flag_exits_zero(self):
        code, out = Workspace(ALPHA_ROWS, [ALPHA_EXPECTED, BETA_EXPECTED]).run()
        self.assertEqual(code, 0, out)
        self.assertIn("1 of 2 studies have no rows", out)

    def test_mismatch_exits_one(self):
        wrong = dict(ALPHA_EXPECTED, improved="3")
        code, out = Workspace(ALPHA_ROWS, [wrong]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("improved/total 2/3 != expected 3/3", out)

    def test_median_within_rounding_passes_and_outside_fails(self):
        rows = [synthetic_row("syn-m1", "synthetic_alpha", "10", "8.96"),
                synthetic_row("syn-m2", "synthetic_alpha", "10", "8.96")]
        ok = expected_row("synthetic_alpha", "2", "2", "-1.0", "-1.0", "-1.0", "consistent")
        self.assertEqual(Workspace(rows, [ok]).run()[0], 0)
        far = expected_row("synthetic_alpha", "2", "2", "-1.2", "-1.0", "-1.0", "consistent")
        self.assertEqual(Workspace(rows, [far]).run()[0], 1)

    def test_invalid_value_exits_one(self):
        rows = [synthetic_row("syn-x", "synthetic_alpha", "1", "2", direction="sideways")]
        code, out = Workspace(rows, [ALPHA_EXPECTED]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("desired_direction 'sideways'", out)

    def test_duplicate_result_id_exits_one(self):
        rows = [ALPHA_ROWS[0], dict(ALPHA_ROWS[1], result_id="syn-a1"), ALPHA_ROWS[2]]
        code, out = Workspace(rows, [ALPHA_EXPECTED]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("duplicate result_id", out)

    def test_unknown_study_exits_one(self):
        rows = [synthetic_row("syn-u", "synthetic_unknown", "1", "2")]
        code, out = Workspace(rows, [ALPHA_EXPECTED]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("unknown study_id", out)

    def test_missing_values_exit_one(self):
        rows = [synthetic_row("syn-v", "synthetic_alpha", baseline="1")]
        code, out = Workspace(rows, [ALPHA_EXPECTED]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("both baseline_value and intervention_value", out)

    def test_wrong_stated_change_or_improved_exits_one(self):
        rows = [dict(ALPHA_ROWS[0], change="-12"), *ALPHA_ROWS[1:]]
        self.assertEqual(Workspace(rows, [ALPHA_EXPECTED]).run()[0], 1)
        rows = [dict(ALPHA_ROWS[0], improved="no"), *ALPHA_ROWS[1:]]
        self.assertEqual(Workspace(rows, [ALPHA_EXPECTED]).run()[0], 1)

    def test_improved_must_be_blank_for_direction_none(self):
        rows = [dict(BETA_ROWS[0], improved="yes"), BETA_ROWS[1]]
        code, out = Workspace(rows, [BETA_EXPECTED]).run()
        self.assertEqual(code, 1, out)

    def test_study_not_in_expected_table_exits_one(self):
        rows = ALPHA_ROWS + [synthetic_row("syn-g", "synthetic_gamma", "1", "0")]
        code, out = Workspace(rows, [ALPHA_EXPECTED]).run()
        self.assertEqual(code, 1, out)
        self.assertIn("not in table1-expected.csv", out)

    def test_label_uses_all_scored_results(self):
        # Primary outcome improves 2/2, but two scored side-effect rows worsen: 2/4 -> mixed.
        rows = [synthetic_row("syn-l1", "synthetic_alpha", "50", "40"),
                synthetic_row("syn-l2", "synthetic_alpha", "50", "30"),
                synthetic_row("syn-l3", "synthetic_alpha", "70", "60", direction="up", primary="no",
                              outcome_type="capability"),
                synthetic_row("syn-l4", "synthetic_alpha", "70", "65", direction="up", primary="no",
                              outcome_type="capability")]
        exp = expected_row("synthetic_alpha", "2", "2", "-15.0", "-20.0", "-10.0", "mixed")
        code, out = Workspace(rows, [exp]).run()
        self.assertEqual(code, 0, out)
        self.assertIn("80%: 0 / 1", out)

    def test_cutoff_report(self):
        code, out = Workspace(ALPHA_ROWS, [ALPHA_EXPECTED]).run()  # 2/3 = 66.7% improved
        for cut in (70, 75, 80, 85, 90):
            self.assertIn(f"{cut}%: 0 / 0", out)


class RepositoryFilesTests(unittest.TestCase):
    def test_real_sheet_has_required_header(self):
        with (ROOT / "coding" / "coding-sheet.csv").open(encoding="utf-8", newline="") as handle:
            self.assertEqual(next(csv.reader(handle)), checker.COLUMNS)

    def test_real_sheet_has_no_synthetic_rows(self):
        text = (ROOT / "coding" / "coding-sheet.csv").read_text(encoding="utf-8")
        self.assertNotIn("synthetic", text.lower())

    def test_expected_table_is_valid(self):
        header, rows = checker.read_csv(ROOT / "coding" / "table1-expected.csv")
        _, corpus = checker.read_csv(ROOT / "docs" / "data" / "corpus.csv")
        self.assertEqual(checker.validate_expected(header, rows, {r["id"] for r in corpus}), [])
        self.assertEqual(len(rows), 41)

    def test_label_may_be_na_only_when_numbers_allow_it(self):
        base = {"study_id": "synthetic_alpha", "primary_outcome": "synthetic rate", "improved": "2", "total": "2",
                "median": "-1", "min": "-2", "max": "0", "label": "n/a", "input": "Bare"}
        check = lambda **new: checker.validate_expected(checker.EXPECTED_COLUMNS, [{**base, **new}], {"synthetic_alpha"})
        self.assertEqual(check(), [])
        self.assertEqual(len(check(improved="n/a")), 1)
        self.assertEqual(len(check(improved="n/a", total="n/a", label="mixed")), 1)
        self.assertEqual(len(check(input="unknown")), 1)

    def test_script_on_repository_files_exits_zero(self):
        result = subprocess.run([sys.executable, str(SCRIPT)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
