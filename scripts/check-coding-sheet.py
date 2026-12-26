#!/usr/bin/env python3
"""Check coding/coding-sheet.csv and recompute the manuscript's Table 1 from it.

The sheet lists every counted result (Section 5.4 of the manuscript). This script:

1. checks required fields, allowed values, unique result_id and known study_id values;
2. recomputes `change` and `improved` from the raw values (for `toward_zero`, the change
   in distance from zero);
3. recomputes, per study, improved/total, median, minimum and maximum on the primary
   outcome, and the label from all scored results, and compares them with
   coding/table1-expected.csv, allowing for rounding;
4. reports how many studies are consistent at cut-offs of 70, 75, 80, 85 and 90%;
5. reports "incomplete" and lists the studies with no rows when the sheet is empty or
   partial (exit 0; exit 1 with --require-complete). Any invalid row or mismatch exits 1.

Python standard library only. Run from any directory.
"""
from __future__ import annotations

import argparse
import csv
import statistics
import sys
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SHEET = ROOT / "coding" / "coding-sheet.csv"
DEFAULT_EXPECTED = ROOT / "coding" / "table1-expected.csv"
DEFAULT_CORPUS = ROOT / "docs" / "data" / "corpus.csv"

COLUMNS = [
    "result_id", "study_id", "fix", "model", "dataset", "condition", "metric", "unit",
    "desired_direction", "is_primary_outcome", "is_scored", "outcome_type", "input_form",
    "baseline_value", "intervention_value", "reported_change", "change", "improved",
    "source_location", "extracted_by", "checked_by", "notes",
]
REQUIRED = [
    "result_id", "study_id", "fix", "model", "dataset", "condition", "metric", "unit",
    "desired_direction", "is_primary_outcome", "is_scored", "outcome_type", "input_form",
    "source_location", "extracted_by",
]
DIRECTIONS = {"up", "down", "toward_zero", "none"}
OUTCOME_TYPES = {"yielding", "correct_input", "capability", "calibration", "apology", "human", "other"}
INPUT_FORMS = {"bare", "evidenced", "not_applicable"}
YES_NO = {"yes", "no"}
EXPECTED_COLUMNS = ["study_id", "primary_outcome", "improved", "total", "median", "min", "max", "label", "input"]
LABELS = {"consistent", "mixed", "little/none", "n/a"}
INPUTS = {"Bare", "Evid.", "Both", "not tested"}
CUTOFFS = (70, 75, 80, 85, 90)
LABEL_CUTOFF = 80  # consistent: at least 80%; mixed: at least 50%; little/none: below 50%
MIXED_CUTOFF = 50


def parse_number(text: str) -> Decimal:
    """Parse a numeric cell; accepts a leading '+' and the Unicode minus sign."""
    cleaned = text.strip().replace("−", "-").replace("+", "", 1)
    try:
        value = Decimal(cleaned)
    except InvalidOperation as exc:
        raise ValueError(f"not a number: {text!r}") from exc
    if not value.is_finite():
        raise ValueError(f"not a finite number: {text!r}")
    return value


def half_unit(value: Decimal) -> Decimal:
    """Half a unit in the last decimal place written, i.e. the rounding allowance."""
    exponent = value.as_tuple().exponent
    return Decimal(5).scaleb(exponent - 1) if isinstance(exponent, int) else Decimal(0)


def recompute_change(row: dict) -> tuple[Decimal | None, Decimal]:
    """Return (change, rounding allowance) from the raw values of one valid row.

    With both raw values, change = intervention - baseline; for toward_zero it is
    |intervention| - |baseline|, so a negative change means closer to zero.
    With only reported_change, change = reported_change (not allowed for toward_zero).
    """
    base, inter, reported = (row["baseline_value"].strip(), row["intervention_value"].strip(),
                             row["reported_change"].strip())
    if base and inter:
        b, i = parse_number(base), parse_number(inter)
        change = abs(i) - abs(b) if row["desired_direction"] == "toward_zero" else i - b
        return change, half_unit(b) + half_unit(i)
    if reported:
        r = parse_number(reported)
        return r, half_unit(r)
    return None, Decimal(0)


def recompute_improved(direction: str, change: Decimal) -> str:
    if direction == "none":
        return ""
    if direction == "up":
        return "yes" if change > 0 else "no"
    return "yes" if change < 0 else "no"  # down and toward_zero


def label_for(share: float, cutoff: float = LABEL_CUTOFF) -> str:
    if share * 100 >= cutoff:
        return "consistent"
    if share * 100 >= MIXED_CUTOFF:
        return "mixed"
    return "little/none"


def read_csv(path: Path) -> tuple[list[str], list[dict]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), list(reader)


def validate_rows(header: list[str], rows: list[dict], known_ids: set[str]) -> tuple[list[str], list[dict]]:
    """Check every row; return (errors, rows enriched with _change and _improved)."""
    errors: list[str] = []
    if header != COLUMNS:
        missing = [c for c in COLUMNS if c not in header]
        extra = [c for c in header if c not in COLUMNS]
        errors.append(f"sheet header differs from the required columns (missing {missing}, unexpected {extra}, "
                      "or wrong order)")
        return errors, []
    seen: set[str] = set()
    good: list[dict] = []
    for number, raw in enumerate(rows, start=2):
        row = {key: (value or "").strip() for key, value in raw.items() if key is not None}
        if None in raw:
            errors.append(f"line {number}: more cells than columns")
            continue
        where = f"line {number} ({row.get('result_id') or 'no result_id'})"
        problems = [f"{field} is empty" for field in REQUIRED if not row.get(field)]
        rid = row.get("result_id", "")
        if rid and rid in seen:
            problems.append(f"duplicate result_id {rid!r}")
        seen.add(rid)
        if row.get("study_id") and row["study_id"] not in known_ids:
            problems.append(f"unknown study_id {row['study_id']!r} (not in docs/data/corpus.csv)")
        checks = [("desired_direction", DIRECTIONS), ("outcome_type", OUTCOME_TYPES),
                  ("input_form", INPUT_FORMS), ("is_primary_outcome", YES_NO), ("is_scored", YES_NO)]
        for field, allowed in checks:
            if row.get(field) and row[field] not in allowed:
                problems.append(f"{field} {row[field]!r} not in {sorted(allowed)}")
        direction = row.get("desired_direction")
        if row.get("is_scored") == "yes" and direction == "none":
            problems.append("is_scored is yes but desired_direction is none")
        if row.get("improved") and row["improved"] not in YES_NO:
            problems.append(f"improved {row['improved']!r} not in ['no', 'yes'] or blank")
        if direction == "none" and row.get("improved"):
            problems.append("improved must be blank when desired_direction is none")
        has_base, has_inter = bool(row.get("baseline_value")), bool(row.get("intervention_value"))
        if has_base != has_inter:
            problems.append("give both baseline_value and intervention_value, or neither")
        if not (has_base and has_inter) and not row.get("reported_change"):
            problems.append("needs baseline_value and intervention_value, or reported_change")
        if direction == "toward_zero" and not (has_base and has_inter):
            problems.append("toward_zero needs both raw values (distance from zero cannot be taken from a change)")
        if problems:
            errors.extend(f"{where}: {p}" for p in problems)
            continue
        try:
            change, allowance = recompute_change(row)
            for field in ("reported_change", "change"):
                if row[field]:
                    parse_number(row[field])
        except ValueError as exc:
            errors.append(f"{where}: {exc}")
            continue
        assert change is not None
        if row["change"]:
            given = parse_number(row["change"])
            if abs(given - change) > allowance + half_unit(given):
                errors.append(f"{where}: change {row['change']} does not match recomputed {change}")
                continue
        if has_base and has_inter and row["reported_change"] and direction != "toward_zero":
            reported = parse_number(row["reported_change"])
            if abs(reported - change) > allowance + half_unit(reported):
                errors.append(f"{where}: reported_change {row['reported_change']} does not match "
                              f"intervention - baseline = {change}")
                continue
        improved = recompute_improved(direction, change)
        if row["improved"] and row["improved"] != improved:
            errors.append(f"{where}: improved {row['improved']!r} but recomputed {improved!r}")
            continue
        row["_change"], row["_improved"] = change, improved
        good.append(row)
    return errors, good


def summarize(rows: list[dict]) -> dict:
    """Recompute one study's Table 1 values from its valid rows."""
    scored = [r for r in rows if r["is_scored"] == "yes"]
    primary = [r for r in rows if r["is_primary_outcome"] == "yes"]
    if any(r["is_scored"] == "yes" for r in primary):
        primary = [r for r in primary if r["is_scored"] == "yes"]
    changes = [float(r["_change"]) for r in primary]
    result = {
        "improved": None, "total": None, "share_primary": None, "share_all": None, "label": "n/a",
        "median": statistics.median(changes) if changes else None,
        "min": min(changes) if changes else None,
        "max": max(changes) if changes else None,
        "primary_metrics": sorted({r["metric"] for r in primary}),
    }
    primary_scored = [r for r in primary if r["is_scored"] == "yes"]
    if primary_scored:
        result["improved"] = sum(r["_improved"] == "yes" for r in primary_scored)
        result["total"] = len(primary_scored)
        result["share_primary"] = result["improved"] / result["total"]
    if scored:
        result["share_all"] = sum(r["_improved"] == "yes" for r in scored) / len(scored)
        result["label"] = label_for(result["share_all"])
    return result


def compare(study: str, got: dict, want: dict) -> list[str]:
    problems = []
    if want["improved"] == "n/a":
        if got["total"] is not None:
            problems.append(f"expected not scored, but {got['total']} primary results are scored")
    elif (got["improved"], got["total"]) != (int(want["improved"]), int(want["total"])):
        problems.append(f"improved/total {got['improved']}/{got['total']} != expected {want['improved']}/{want['total']}")
    for key in ("median", "min", "max"):
        expected = parse_number(want[key])
        if got[key] is None:
            problems.append(f"{key}: no primary results to compute it from")
        elif abs(Decimal(repr(got[key])) - expected) > half_unit(expected) + Decimal("1e-9"):
            problems.append(f"{key} {got[key]:g} != expected {want[key]} (allowing for rounding)")
    if got["label"] != want["label"]:
        problems.append(f"label {got['label']!r} != expected {want['label']!r}")
    return [f"{study}: {p}" for p in problems]


def validate_expected(header: list[str], rows: list[dict], known_ids: set[str]) -> list[str]:
    errors = []
    if header != EXPECTED_COLUMNS:
        return [f"table1-expected.csv header {header} != {EXPECTED_COLUMNS}"]
    seen = set()
    for row in rows:
        sid = row["study_id"]
        if sid in seen:
            errors.append(f"table1-expected.csv: duplicate study_id {sid!r}")
        seen.add(sid)
        if sid not in known_ids:
            errors.append(f"table1-expected.csv: unknown study_id {sid!r}")
        if row["label"] not in LABELS:
            errors.append(f"table1-expected.csv: {sid}: label {row['label']!r} not in {sorted(LABELS)}")
        if row["input"] not in INPUTS:
            errors.append(f"table1-expected.csv: {sid}: input {row['input']!r} not in {sorted(INPUTS)}")
        # The label can be n/a while the main outcome is scored, but not the reverse.
        if (row["improved"] == "n/a") != (row["total"] == "n/a"):
            errors.append(f"table1-expected.csv: {sid}: improved and total must both be n/a or neither")
        elif row["improved"] == "n/a" and row["label"] != "n/a":
            errors.append(f"table1-expected.csv: {sid}: label must be n/a when improved and total are n/a")
        try:
            for key in ("median", "min", "max"):
                parse_number(row[key])
            if row["improved"] != "n/a":
                int(row["improved"]), int(row["total"])
        except ValueError as exc:
            errors.append(f"table1-expected.csv: {sid}: {exc}")
    return errors


def run(sheet: Path, expected_path: Path, corpus: Path, require_complete: bool, out=sys.stdout) -> int:
    def say(text=""):
        print(text, file=out)

    _, corpus_rows = read_csv(corpus)
    known_ids = {r["id"] for r in corpus_rows}
    exp_header, exp_rows = read_csv(expected_path)
    errors = validate_expected(exp_header, exp_rows, known_ids)
    expected = {r["study_id"]: r for r in exp_rows}

    header, rows = read_csv(sheet)
    row_errors, good = validate_rows(header, rows, known_ids)
    errors.extend(row_errors)

    by_study: dict[str, list[dict]] = {}
    for row in good:
        by_study.setdefault(row["study_id"], []).append(row)
    # A study with an invalid row is not compared: its totals would be wrong.
    raw_counts: dict[str, int] = {}
    for row in rows:
        sid = (row.get("study_id") or "").strip()
        raw_counts[sid] = raw_counts.get(sid, 0) + 1
    bad_studies = {sid for sid, n in raw_counts.items() if sid and n != len(by_study.get(sid, []))}

    summaries = {}
    mismatches = []
    for study, study_rows in sorted(by_study.items()):
        if study in bad_studies:
            continue
        summaries[study] = got = summarize(study_rows)
        if study not in expected:
            mismatches.append(f"{study}: has rows in the sheet but is not in table1-expected.csv")
            continue
        mismatches.extend(compare(study, got, expected[study]))
        if len(got["primary_metrics"]) > 1:
            say(f"note: {study} has more than one primary metric: {got['primary_metrics']}")
    errors.extend(mismatches)

    present = set(by_study) | bad_studies
    missing = [s for s in expected if s not in present]
    say(f"Coding sheet: {len(rows)} rows, {len(present)} of {len(expected)} Table 1 studies present.")

    compared = [s for s in summaries if s in expected]
    scored = [s for s in compared if summaries[s]["share_all"] is not None]
    if compared:
        say(f"Studies compared with Table 1: {len(compared)} ({len(scored)} scored).")
        say("Consistent studies by cut-off (all scored results / primary outcome only):")
        for cut in CUTOFFS:
            all_n = sum(summaries[s]["share_all"] * 100 >= cut for s in scored)
            main_n = sum(summaries[s]["share_primary"] is not None and summaries[s]["share_primary"] * 100 >= cut
                         for s in scored)
            say(f"  {cut}%: {all_n} / {main_n}")
        if missing:
            say("  (counts cover only the studies present; the manuscript's counts need the full sheet)")

    if errors:
        say(f"\nFAILED: {len(errors)} problem(s)")
        for error in errors:
            say(f"  - {error}")
    if missing:
        say(f"\nStatus: incomplete. {len(missing)} of {len(expected)} studies have no rows:")
        for study in missing:
            say(f"  - {study}")
    elif not errors:
        say("\nStatus: complete. Every Table 1 study is present and matches.")
    if errors:
        return 1
    if missing and require_complete:
        say("\n--require-complete: failing because studies are missing.")
        return 1
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--sheet", type=Path, default=DEFAULT_SHEET)
    parser.add_argument("--expected", type=Path, default=DEFAULT_EXPECTED)
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--require-complete", action="store_true",
                        help="exit 1 if any Table 1 study has no rows")
    args = parser.parse_args(argv)
    return run(args.sheet, args.expected, args.corpus, args.require_complete)


if __name__ == "__main__":
    sys.exit(main())
