# Independent paper-classification protocol · v1

**Corpus:** `agreeing-right-reasons-76-v1`  
**Codebook:** `taxonomy-v1`  
**App:** https://pradeeeppp.github.io/sycophancy-retention-survey/

## Scope and status

This is a **post hoc independent classification check** of the 76 studies in the author-supplied survey manuscript. The artifact is initially blank: no human ratings, completed review claims, or agreement findings are supplied.

The unit is a study, identified by its manuscript citation key. The primary endpoint is agreement on the **six contribution branches** (five connected branches plus background); agreement on the **15 subtopics** is a second endpoint. Branches are derived from the chosen subtopic, not separately elicited. Study role and overlapping behavior families are recorded separately.

This check does not establish screening recall, comprehensive search coverage, correctness of numerical extraction, or the correctness of the intervention-effect labels. A “consistent” improvement label is a computation from extracted comparisons, not a category a reviewer should guess.

## 1. Agree on rules before coding

1. Two human reviewers read the same [codebook](data/codebook.json).
2. Agree who uses Reviewer A and Reviewer B; each uses their own device or browser profile. There is one reviewer workspace per browser profile on this site.
3. Decide whether both will also code the optional settings, synthesis eligibility, and outcome-grid fields. If not, leave those fields unassessed.
4. Prefer a small calibration exercise on studies outside the included 76. Discuss ambiguous category boundaries and freeze the rules before the main round.
5. If included studies are used for calibration, record their citation keys and the procedure. Re-code them independently after the rules are frozen. Report the sensitivity estimate excluding the union of both reviewers’ declared calibration papers; do not silently present discussed judgments as fresh independent observations.
6. If definitions or membership change, increment the codebook/corpus version and start a new documented round. Do not pool files across versions.

The manuscript already contains assignments. Authors may have seen them. This is not necessarily a blind study: disclose prior exposure. Do not use an existing assignment as the answer key. The app displays neutral bibliographic metadata and source links, not existing paper placements or suggested labels.

## 2. Code independently

For every paper, read the published full text and enter:

| Field | Rule |
|---|---|
| Primary subtopic | Exactly one of 15, by the central question/contribution; branch follows automatically. |
| Study role | Original research, review, or foundational theory. Background placement and study role are distinct. |
| Behavior families | Select all directly studied: sycophancy/conformity, apology/responsibility, acknowledgement/correction. “Adjacent background only” is exclusive. |
| Source and rationale | Page/section/table/figure locator and a short explanation supporting the coding decisions. |
| Confidence | High, medium or low. This is a reviewer aid, not an outcome used to weight agreement. |
| Discussion flag | Optional. Retains an issue for later without showing the other reviewer’s judgments. |

Optional fields:

- **Settings:** text, vision/video, multi-agent, human participants, or conceptual/background only. A completely unassessed set is missing, not an all-negative vector.
- **Numerical-synthesis eligibility:** relevant fix, same-system/same-data untreated comparison, and exact paired values or exact change on a directionally interpretable outcome are all required. Record which criterion fails.
- **Grid cells A–D:** measured separately, pooled, not measured, not applicable, or unclear. Follow the manuscript appendix’s intervention-comparison scope. Explicit “not applicable” differs from missing.
- **Correction evidence type:** reasoned/checkable evidence, bare correct suggestion, both distinguishable, not tested, or unclear. Bare correct suggestions remain a C–D boundary case.

The app autosaves locally. Mark a paper complete only after checking the source. Editing a completed independent record returns it to draft and requires completion again. Work in manageable batches, export a JSON backup after each session, and retain it outside the browser. CSV is for inspection; JSON is the resumable format.

Do not see the other reviewer’s current-round codes before finalizing your own. Shared AI-generated codes cannot count as two independent human judgments. If AI or existing AI-written study notes assisted the review, disclose the assistance and personally verify the evidence.

## 3. Freeze the independent records

Each reviewer completes all 76 core records, then chooses **Finalize independent ratings**:

- Declare prior exposure to the manuscript’s categories (`yes`, `no`, or `unsure`).
- Describe AI/tool assistance, or explicitly say none.
- Record included calibration papers and the procedure.
- Attest to personal full-text checking and coding before viewing the other reviewer’s current-round judgments.

Finalizing makes that workspace read-only and downloads a `FINAL.json` file. Keep the original. Finalization timestamps and attestations are workflow metadata; the static app cannot authenticate human identity or enforce independence outside the app.

If a genuine clerical error is discovered after finalization, retain the original export and document the correction as a new version/round, including whether the other reviewer’s ratings were already seen. Do not silently overwrite an original to raise agreement.

## 4. Calculate agreement before discussion

A coordinator loads the finalized A and B files in **Agreement**. Files must have the same corpus and codebook, all 76 core records, distinct reviewer identifiers/slots, and distinct session IDs.

For each nominal variable:

```text
P_o = number of exact matches / number of complete pairs
P_e = sum over categories c of (n_A,c / n) × (n_B,c / n)
Cohen's κ = (P_o − P_e) / (1 − P_e)
```

- **Primary analysis:** all 76 independently coded studies, including background placements.
- **Denominators:** complete pairs for each field. Unassessed/unclear optional judgments are excluded for that field and counted as missing. Explicit “not measured” and “not applicable” remain categories.
- **Hierarchy:** branch and subtopic have separate nominal, unweighted κ values.
- **Multiple labels:** each behavior and assessed-setting tag has a separate yes/no κ. Behavior sets also receive exact-set agreement and mean Jaccard overlap. No pooled κ across unrelated dimensions.
- **Undefined:** no pairs, or expected agreement of 1, yields undefined κ. Do not report it as zero or infer reliability from constant labels.
- **Uncertainty:** branch/subtopic receive 95% paired-paper percentile bootstrap intervals, 2,000 resamples, seed `20261220`. Undefined bootstrap estimates are omitted; the interval is suppressed if fewer than 90% of resamples are valid. The valid-resample count is exported. These are approximate descriptive intervals, not a basis for an arbitrary pass threshold.
- **Calibration sensitivity:** repeat the analysis after excluding the union of declared calibration papers, and report that denominator.
- **Prevalence:** inspect contingency tables and each reviewer’s category frequencies. High raw agreement can coexist with low or undefined κ.

Export the agreement report before reconciliation. The report includes raw counts, per-field denominators, marginal frequencies and confusion matrices in machine-readable exports.

## 5. Reconcile without overwriting

The disagreement queue includes differences in any classification field, including one-sided missing optional fields. It can therefore be larger than the number of primary-topic disagreements. Evidence wording and confidence differences alone do not count as taxonomy disagreements.

Discuss the source and the codebook rule. Select or edit the consensus classification and record a shared rationale. If needed, consult a third person and name that procedure in the note. The app does not pretend to adjudicate.

Both original ratings remain immutable inputs to agreement. Consensus is a separate dataset and is exportable once every differing paper has a recorded resolution. Unchanged, already-agreed rows are carried through explicitly as such.

Keep:

1. Both finalized independent files.
2. Agreement-workspace backup (contains both originals and saved reconciliation).
3. Agreement statistics and contingency CSVs.
4. Final consensus classifications and reconciliation notes.
5. The exact manifest/codebook/software release.

## 6. Report and archive

Replace the draft’s “we do not report an inter-coder agreement statistic” only after the review is complete. Use the generated `.tex` paragraph, review all disclosures, and state:

- what was independently classified, by how many people, and when;
- the corpus and codebook versions, calibration and prior-exposure procedure;
- exact agreement, κ and denominators separately for the relevant dimensions;
- how disagreements were resolved;
- what the agreement does and does not establish.

Do not claim “double extraction” or inter-rater reliability of the numeric outcomes on the basis of this taxonomy check. Verify numeric extraction separately if that is a claim the paper needs.

The live app URL is a useful companion link, but is not itself an archive of completed ratings. Publish reviewer-approved, de-identified exports in a frozen repository release; an archival DOI (for example, a deposited release) can provide a durable paper citation. No ratings are automatically uploaded or made public by this app.

## Corpus reconciliation

The 76-study manuscript set consists of the repository’s 72-study reading list plus:

- `petrov2026brokenmath` — BrokenMath.
- `baek2026researchers` — Sycophancy Towards Researchers Drives Performative Misalignment.
- `liu2025unveiling` — Unveiling the Ignorance of MLLMs.
- `deng2025words` — Words or Vision.

Metadata was transcribed from repository commit `020ea096da3d5b632cd7561330628d0460c9c14b` and manuscript citation identities. This artifact does not certify the publication metadata or re-run full-text inclusion screening. Reviewers should flag inaccessible or mismatched records rather than invent a classification.
