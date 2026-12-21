// Pure data validation and statistics. Shared by the app and node:test.
export const SCHEMA = "paper-review/1";
export const SITE = "https://pradeeeppp.github.io/sycophancy-retention-survey/";
export const clone = value => JSON.parse(JSON.stringify(value));
const ids = values => values.map(v => v.id);
const text = value => typeof value === "string";
const nonempty = value => text(value) && value.trim().length > 0;
const date = value => nonempty(value) && Number.isFinite(Date.parse(value));
const known = (value, choices) => value == null || choices.includes(value);
const sorted = values => [...values].sort();
const sameSet = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const missing = value => value == null || value === "" || value === "unclear";
const requireThat = (condition, message) => { if (!condition) throw new Error(message); };

export function blankRating(paperId) {
  return { paperId, status: "draft", topic: null, role: null, behaviors: [], settings: [],
    eligibility: null, cells: { A: null, B: null, C: null, D: null }, correctionEvidence: null,
    confidence: null, evidence: "", flagged: false, updatedAt: null };
}

export function validateRating(row, book, completeRequired = false) {
  requireThat(row && typeof row === "object" && !Array.isArray(row), "Invalid rating record.");
  requireThat(nonempty(row.paperId), "A rating is missing its paper ID.");
  const prefix = `${row.paperId}: `;
  requireThat(["draft", "complete"].includes(row.status), prefix + "invalid status.");
  requireThat(known(row.topic, ids(book.topics)), prefix + "unknown subtopic.");
  requireThat(known(row.role, ids(book.roles)), prefix + "unknown study role.");
  requireThat(known(row.eligibility, ids(book.eligibility)), prefix + "unknown eligibility code.");
  requireThat(known(row.correctionEvidence, ids(book.correctionEvidence)), prefix + "unknown correction-evidence code.");
  requireThat(known(row.confidence, ["high", "medium", "low"]), prefix + "invalid confidence.");
  for (const [field, choices] of [["behaviors", book.behaviors], ["settings", book.settings]]) {
    const values = row[field];
    requireThat(Array.isArray(values) && values.every(v => ids(choices).includes(v)) &&
      new Set(values).size === values.length, prefix + `invalid ${field}.`);
    requireThat(!values.includes("background") || values.length === 1,
      prefix + `"background only" cannot be combined with other ${field}.`);
  }
  requireThat(row.cells && typeof row.cells === "object" && !Array.isArray(row.cells) &&
    Object.keys(row.cells).length === 4 && ids(book.cells).every(c => Object.hasOwn(row.cells, c)),
    prefix + "grid cells A–D are required (unassessed cells may be null).");
  for (const c of book.cells) {
    requireThat(known(row.cells[c.id], ids(book.coverage)), prefix + `invalid cell ${c.id}.`);
  }
  requireThat(text(row.evidence) && row.evidence.length <= 20000, prefix + "invalid source/rationale.");
  requireThat(typeof row.flagged === "boolean", prefix + "invalid flag.");
  requireThat(row.updatedAt == null || date(row.updatedAt), prefix + "invalid timestamp.");
  if (completeRequired || row.status === "complete") {
    requireThat(row.status === "complete", prefix + "not marked complete.");
    requireThat(row.topic && row.role && row.behaviors.length && row.confidence && nonempty(row.evidence),
      prefix + "choose a subtopic, role, behavior family, confidence, and add a source locator/rationale.");
  }
  return row;
}

export function makeExport(workspace, corpus, book) {
  return {
    schema: SCHEMA, corpusId: corpus.id, codebookId: book.id,
    paperIds: corpus.papers.map(p => p.id),
    sessionId: workspace.sessionId, startedAt: workspace.startedAt,
    exportedAt: new Date().toISOString(), lockedAt: workspace.lockedAt || null,
    attestation: workspace.attestation === true,
    reviewer: clone(workspace.reviewer),
    ratings: corpus.papers.map(p => clone(workspace.ratings[p.id] || blankRating(p.id))),
    history: clone(workspace.history || []),
  };
}

export function validateExport(data, corpus, book, requireFinal = false) {
  requireThat(data && data.schema === SCHEMA, "This is not a paper-review/1 rating export.");
  requireThat(data.corpusId === corpus.id, "Corpus version mismatch. Both reviewers must use the same frozen 76-study manifest.");
  requireThat(data.codebookId === book.id, "Codebook version mismatch. Do not combine coding rounds.");
  const paperIds = corpus.papers.map(p => p.id);
  requireThat(Array.isArray(data.paperIds) && data.paperIds.length === paperIds.length &&
    sameSet(data.paperIds, paperIds), "The exported paper set differs from the frozen manifest.");
  requireThat(nonempty(data.sessionId) && date(data.startedAt) && date(data.exportedAt), "Missing or invalid session metadata.");
  requireThat(data.lockedAt == null || date(data.lockedAt), "Invalid finalization timestamp.");
  requireThat(typeof data.attestation === "boolean", "Missing independence attestation.");
  const reviewer = data.reviewer;
  requireThat(reviewer && ["A", "B"].includes(reviewer.slot) && nonempty(reviewer.name) &&
    reviewer.name.trim().length <= 120, "Reviewer slot and name/initials (up to 120 characters) are required.");
  requireThat(known(reviewer.exposure, ["no", "yes", "unsure"]), "Invalid prior-exposure disclosure.");
  requireThat(text(reviewer.assistance) && reviewer.assistance.length <= 20000, "Invalid assistance disclosure.");
  requireThat(text(reviewer.calibrationNote) && reviewer.calibrationNote.length <= 20000, "Invalid calibration note.");
  requireThat(Array.isArray(reviewer.calibrationIds) && reviewer.calibrationIds.length <= paperIds.length &&
    reviewer.calibrationIds.every(id => paperIds.includes(id)) &&
    new Set(reviewer.calibrationIds).size === reviewer.calibrationIds.length, "Invalid or duplicate calibration paper IDs.");
  requireThat(Array.isArray(data.ratings) && data.ratings.length === paperIds.length, "Expected exactly one rating record per paper, including drafts.");
  requireThat(new Set(data.ratings.map(r => r?.paperId)).size === paperIds.length, "Duplicate or missing paper IDs in ratings.");
  const final = requireFinal || !!data.lockedAt;
  for (const row of data.ratings) {
    requireThat(paperIds.includes(row?.paperId), "Unknown paper ID in ratings.");
    validateRating(row, book, final);
  }
  requireThat(Array.isArray(data.history), "Invalid history.");
  if (final) {
    requireThat(date(data.lockedAt) && data.attestation === true, "Use a finalized independent export, not a draft backup.");
    requireThat(reviewer.exposure && nonempty(reviewer.assistance), "Complete prior-exposure and AI/tool-use disclosures before finalizing.");
    requireThat(!reviewer.calibrationIds.length || nonempty(reviewer.calibrationNote), "Describe calibration for the listed papers.");
  }
  return clone(data);
}

export function validatePair(first, second, corpus, book) {
  const a = validateExport(first, corpus, book, true);
  const b = validateExport(second, corpus, book, true);
  requireThat(a.reviewer.slot !== b.reviewer.slot, "Load one Reviewer A file and one Reviewer B file.");
  requireThat(a.sessionId !== b.sessionId, "These exports come from the same review session.");
  requireThat(a.reviewer.name.trim().toLowerCase() !== b.reviewer.name.trim().toLowerCase(),
    "Use distinct reviewer names/initials. Agreement requires two independent human reviewers.");
  return a.reviewer.slot === "A" ? [a, b] : [b, a];
}

/** Nominal, unweighted Cohen's kappa using complete pairs for this field only. */
export function nominalAgreement(a, b, categories = []) {
  requireThat(a.length === b.length, "Paired arrays must have equal lengths.");
  const pairs = a.map((x, i) => [x, b[i]]).filter(([x, y]) => !missing(x) && !missing(y));
  const labels = [...new Set([...categories, ...pairs.flat()])];
  const countsA = Object.fromEntries(labels.map(v => [v, 0]));
  const countsB = Object.fromEntries(labels.map(v => [v, 0]));
  const matrix = labels.map(() => labels.map(() => 0));
  const index = new Map(labels.map((v, i) => [v, i]));
  let agreements = 0;
  for (const [x, y] of pairs) {
    countsA[x]++;
    countsB[y]++;
    matrix[index.get(x)][index.get(y)]++;
    if (x === y) agreements++;
  }
  const n = pairs.length;
  const observed = n ? agreements / n : null;
  const expected = n ? labels.reduce((sum, label) => sum + countsA[label] * countsB[label], 0) / (n * n) : null;
  const kappa = n && expected < 1 - 1e-12 ? (observed - expected) / (1 - expected) : null;
  return { total: a.length, n, agreements, observed, expected, kappa, labels, countsA, countsB, matrix,
    missingA: a.filter(missing).length, missingB: b.filter(missing).length, excluded: a.length - n,
    reason: !n ? "No paired ratings." : kappa == null ? "Undefined: expected agreement is 1 (constant identical coding)." : null };
}

/** Paired-paper percentile bootstrap; fixed PRNG seed makes reports reproducible. */
export function bootstrapKappa(a, b, iterations = 2000, seed = 20261220) {
  const pairs = a.map((x, i) => [x, b[i]]).filter(([x, y]) => !missing(x) && !missing(y));
  if (pairs.length < 2 || nominalAgreement(a, b).kappa == null) {
    return { low: null, high: null, valid: 0, iterations, seed, reason: "Not estimable." };
  }
  let state = seed >>> 0;
  const random = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const values = [];
  for (let j = 0; j < iterations; j++) {
    const sample = Array.from({ length: pairs.length }, () => pairs[Math.floor(random() * pairs.length)]);
    const value = nominalAgreement(sample.map(p => p[0]), sample.map(p => p[1])).kappa;
    if (value != null) values.push(value);
  }
  values.sort((x, y) => x - y);
  const usable = values.length >= iterations * 0.9;
  return { low: usable ? values[Math.floor((values.length - 1) * 0.025)] : null,
    high: usable ? values[Math.ceil((values.length - 1) * 0.975)] : null,
    valid: values.length, iterations, seed, reason: usable ? null : "Too many degenerate resamples; interval omitted." };
}

export function dimensions(book) {
  const branch = new Map(book.topics.map(t => [t.id, t.branch]));
  return [
    { id: "branch", label: "Primary branch", choices: book.branches, get: r => branch.get(r.topic) ?? null },
    { id: "topic", label: "Primary subtopic", choices: book.topics, get: r => r.topic },
    { id: "role", label: "Study role", choices: book.roles, get: r => r.role },
    ...book.behaviors.map(v => ({ id: `behavior:${v.id}`, label: `Behavior · ${v.label}`,
      choices: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }],
      get: r => r.behaviors.length ? (r.behaviors.includes(v.id) ? "yes" : "no") : null })),
    { id: "eligibility", label: "Numerical-synthesis eligibility", choices: book.eligibility, get: r => r.eligibility },
    ...book.settings.map(v => ({ id: `setting:${v.id}`, label: `Setting · ${v.label}`,
      choices: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }],
      get: r => r.settings.length ? (r.settings.includes(v.id) ? "yes" : "no") : null })),
    ...book.cells.map(v => ({ id: `cell:${v.id}`, label: `Grid coverage · ${v.id}`, choices: book.coverage, get: r => r.cells[v.id] })),
    { id: "correctionEvidence", label: "Valid-correction evidence type", choices: book.correctionEvidence, get: r => r.correctionEvidence },
  ];
}

export function differences(a, b, book) {
  const fields = [
    ["topic", "Primary subtopic"], ["role", "Study role"], ["behaviors", "Behavior families"],
    ["settings", "Settings"], ["eligibility", "Synthesis eligibility"], ["correctionEvidence", "Correction evidence"],
    ...book.cells.map(c => [`cell:${c.id}`, `Grid cell ${c.id}`]),
  ];
  return fields.flatMap(([id, label]) => {
    const get = r => id.startsWith("cell:") ? r.cells[id.slice(5)] : r[id];
    const x = get(a), y = get(b);
    const equal = Array.isArray(x) ? sameSet(x, y) : x === y;
    return equal ? [] : [{ id, label, a: x, b: y }];
  });
}

export function analyze(first, second, corpus, book) {
  const [a, b] = validatePair(first, second, corpus, book);
  const byA = new Map(a.ratings.map(r => [r.paperId, r]));
  const byB = new Map(b.ratings.map(r => [r.paperId, r]));
  const papers = corpus.papers.map(p => ({ paperId: p.id, a: byA.get(p.id), b: byB.get(p.id) }));
  const calculate = rows => dimensions(book).map(d => {
    const av = rows.map(p => d.get(p.a)), bv = rows.map(p => d.get(p.b));
    return { id: d.id, label: d.label, choices: d.choices,
      ...nominalAgreement(av, bv, d.choices.filter(c => c.id !== "unclear").map(c => c.id)),
      ...(["branch", "topic"].includes(d.id) ? { ci: bootstrapKappa(av, bv) } : {}) };
  });
  const calibrationIds = [...new Set([...a.reviewer.calibrationIds, ...b.reviewer.calibrationIds])].sort();
  const conflicts = papers.map(p => ({ paperId: p.paperId, fields: differences(p.a, p.b, book) })).filter(p => p.fields.length);
  const exact = papers.filter(p => sameSet(p.a.behaviors, p.b.behaviors)).length;
  const jaccard = papers.reduce((sum, p) => {
    const union = new Set([...p.a.behaviors, ...p.b.behaviors]).size;
    const intersection = p.a.behaviors.filter(v => p.b.behaviors.includes(v)).length;
    return sum + intersection / union;
  }, 0) / papers.length;
  return {
    corpusId: corpus.id, codebookId: book.id, n: papers.length,
    reviewers: [a.reviewer, b.reviewer], lockedAt: [a.lockedAt, b.lockedAt],
    metrics: calculate(papers), conflicts, calibrationIds,
    sensitivity: calibrationIds.length ? calculate(papers.filter(p => !calibrationIds.includes(p.paperId))) : null,
    behaviorSets: { n: papers.length, agreements: exact, exactAgreement: exact / papers.length, meanJaccard: jaccard },
    method: "Pre-reconciliation nominal Cohen's kappa; per-field complete pairs. Blank/unclear optional fields excluded, explicit not-measured/not-applicable retained. 95% paired-paper percentile bootstrap intervals for branch/subtopic only (2,000 draws; seed 20261220); undefined resamples omitted and interval suppressed if fewer than 90% are valid. Each behavior/setting tag is a separate binary decision; no pooled kappa across dimensions.",
  };
}

export const pct = value => value == null ? "—" : `${(100 * value).toFixed(1)}%`;
export const fixed = value => value == null ? "undefined" : value.toFixed(3);
export const latexEscape = value => String(value).replace(/[\\{}$&#%_~^]/g, c =>
  ({ "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "#": "\\#",
    "%": "\\%", "_": "\\_", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" })[c]);

/** Quote CSV fields and neutralize spreadsheet formulas in free text. */
export function csv(rows) {
  return "\uFEFF" + rows.map(row => row.map(value => {
    let s = value == null ? "" : String(value);
    if (typeof value === "string" && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return `"${s.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n") + "\r\n";
}

export function ratingsCsv(data, corpus) {
  const lookup = new Map(corpus.papers.map(p => [p.id, p]));
  return csv([["paper_id", "title", "reviewer", "status", "topic", "role", "behaviors", "settings",
    "eligibility", "cell_A", "cell_B", "cell_C", "cell_D", "correction_evidence", "confidence", "source_and_rationale", "flagged", "updated_at"],
  ...data.ratings.map(r => [r.paperId, lookup.get(r.paperId).title, data.reviewer.name, r.status, r.topic, r.role,
    r.behaviors.join(";"), r.settings.join(";"), r.eligibility, ...["A", "B", "C", "D"].map(c => r.cells[c]),
    r.correctionEvidence, r.confidence, r.evidence, r.flagged, r.updatedAt])]);
}

export function agreementCsv(report) {
  return csv([["dimension", "paired_n", "total_n", "agreements", "agreement_percent", "expected_agreement",
    "cohens_kappa", "ci_low", "ci_high", "bootstrap_valid", "missing_A", "missing_B", "excluded_pairs", "undefined_reason"],
  ...report.metrics.map(m => [m.label, m.n, m.total, m.agreements, m.observed == null ? null : m.observed * 100,
    m.expected, m.kappa, m.ci?.low, m.ci?.high, m.ci?.valid, m.missingA, m.missingB, m.excluded, m.reason])]);
}

export function matricesCsv(report) {
  return csv([["dimension", "reviewer_A_code", "reviewer_B_code", "count"],
    ...report.metrics.flatMap(m => m.labels.flatMap((a, i) => m.labels.map((b, j) => [m.label, a, b, m.matrix[i][j]])))]);
}

export function reportMarkdown(report, resolutions = {}) {
  const resolved = report.conflicts.filter(c => resolutions[c.paperId]).length;
  const lines = [
    "# Independent paper-classification agreement", "",
    `Corpus: ${report.corpusId}; codebook: ${report.codebookId}.`,
    `Both reviewers finalized ${report.n} classifications before comparison.`,
    "", "| Dimension | Paired n | Exact agreement | Cohen's κ | 95% bootstrap CI | Excluded |",
    "|---|---:|---:|---:|---|---:|",
    ...report.metrics.map(m => `| ${m.label} | ${m.n} | ${m.agreements}/${m.n} (${pct(m.observed)}) | ${fixed(m.kappa)} | ${m.ci?.low != null ? `${fixed(m.ci.low)} to ${fixed(m.ci.high)}` : "—"} | ${m.excluded} |`),
    "", `Behavior-tag exact-set agreement: ${report.behaviorSets.agreements}/${report.n} (${pct(report.behaviorSets.exactAgreement)}); mean Jaccard: ${fixed(report.behaviorSets.meanJaccard)}.`,
    "", report.method,
    "", "Undefined kappa is not zero and is not evidence of perfect reliability. Check the exported contingency tables and marginal category counts; prevalence can strongly affect kappa.",
    "", "## Reconciliation",
    `${report.conflicts.length} papers differ on at least one classification field; ${resolved} currently have a recorded consensus decision. These decisions do not change the statistics above.`,
    "", "## Reviewer disclosures",
  ];
  for (const r of report.reviewers) {
    lines.push("", `### Reviewer ${r.slot}: ${r.name}`, `Prior exposure to manuscript categories: ${r.exposure}.`,
      `AI/tool assistance: ${r.assistance}`, `Calibration papers: ${r.calibrationIds.join(", ") || "none declared"}.`,
      `Calibration procedure: ${r.calibrationNote || "none declared"}.`);
  }
  if (report.sensitivity) {
    lines.push("", "## Sensitivity: excluding all declared calibration papers",
      `Excluded IDs: ${report.calibrationIds.join(", ")}.`,
      ...report.sensitivity.slice(0, 3).map(m => `- ${m.label}: n=${m.n}, agreement=${pct(m.observed)}, κ=${fixed(m.kappa)}.`));
  }
  lines.push("", "This analysis concerns study classification, not the correctness of extracted numerical outcomes, screening recall, or the survey's intervention-effect labels.",
    "", `Artifact: ${SITE}`, "");
  return lines.join("\n");
}

export function reportLatex(report, resolutions = {}) {
  const [branch, topic] = report.metrics;
  const resolved = report.conflicts.filter(c => resolutions[c.paperId]).length;
  const interval = m => m.ci?.low != null ? ` (95\\% paired-paper bootstrap CI ${fixed(m.ci.low)}--${fixed(m.ci.high)})` : "";
  const statistic = m => m.kappa == null
    ? `Cohen's $\\kappa$ was undefined because the marginal codes were constant`
    : `Cohen's $\\kappa=${fixed(m.kappa)}$${interval(m)}`;
  let result = `% Generated from finalized independent ratings; review disclosures before inserting.\n` +
    `\\paragraph{Inter-reviewer agreement.}\nTwo human reviewers independently assigned a primary contribution subtopic, study role, and overlapping behavior-family tags to each of the ${report.n} studies using codebook \\texttt{${latexEscape(report.codebookId)}}. ` +
    `Primary branches were derived from the subtopic hierarchy. Before reconciliation, branch agreement was ${latexEscape(pct(branch.observed))} (${branch.agreements}/${branch.n}); ${statistic(branch)}. ` +
    `Subtopic agreement was ${latexEscape(pct(topic.observed))} (${topic.agreements}/${topic.n}); ${statistic(topic)}. ` +
    `We computed nominal, unweighted agreement separately for each dimension. Optional dimensions use their own paired denominators, with missing or uncertain judgments excluded. ` +
    `The original ratings were retained separately from consensus decisions. `;
  result += resolved === report.conflicts.length
    ? `All ${report.conflicts.length} papers with differing classification fields have a recorded consensus decision. `
    : `At the time of this export, ${resolved} of ${report.conflicts.length} papers with differing classification fields had a recorded consensus decision. `;
  result += `The codebook, frozen corpus, and review software are available at \\url{${SITE}}. ` +
    `This agreement assessment concerns study classification, not the accuracy of numerical outcome extraction.\n`;
  result += `\nThis classification check was conducted after the draft taxonomy had been assembled. `;
  for (const r of report.reviewers) {
    const exposure = {yes:"prior exposure",no:"no prior exposure",unsure:"uncertain prior exposure"}[r.exposure];
    const assistance = latexEscape(r.assistance.trim());
    const calibration = latexEscape(r.calibrationNote.trim());
    result += `Reviewer ${r.slot} reported ${exposure} to the manuscript's existing assignments. ` +
      `Their AI/tool-assistance disclosure was: ${assistance}${/[.!?]$/.test(assistance) ? "" : "."} `;
    if (calibration) result += `Reviewer ${r.slot}'s calibration procedure was: ${calibration}${/[.!?]$/.test(calibration) ? "" : "."} `;
  }
  if (report.sensitivity) {
    const m = report.sensitivity[0];
    result += `\nExcluding the ${report.calibrationIds.length} studies discussed during calibration, primary-branch agreement was ${latexEscape(pct(m.observed))} (${m.agreements}/${m.n}); Cohen's $\\kappa$ was ${fixed(m.kappa)}.\n`;
  }
  return result + "\n";
}

export function consensusExport(pair, resolutions, corpus, book) {
  const [a, b] = validatePair(...pair, corpus, book);
  const report = analyze(a, b, corpus, book);
  const conflicts = new Set(report.conflicts.map(c => c.paperId));
  requireThat(report.conflicts.every(c => resolutions[c.paperId]), "Resolve all differing papers before exporting the consensus dataset.");
  const rows = a.ratings.map(r => {
    if (!conflicts.has(r.paperId)) return { ...clone(r), resolution: "Already agreed", resolutionNote: "", resolvedAt: null };
    const saved = resolutions[r.paperId];
    validateRating(saved.rating, book, true);
    requireThat(saved.rating.paperId === r.paperId && nonempty(saved.note) && saved.note.length <= 20000 && date(saved.resolvedAt), "Invalid consensus record.");
    return { ...clone(saved.rating), resolution: "Reconciled", resolutionNote: saved.note, resolvedAt: saved.resolvedAt };
  });
  const enriched = rows.map(r => ({ ...r, branch: book.topics.find(t => t.id === r.topic).branch }));
  const counts = (list, field) => Object.fromEntries(list.map(v => [v.id, enriched.filter(r => r[field] === v.id).length]));
  return { schema: "paper-consensus/1", corpusId: corpus.id, codebookId: book.id,
    createdAt: new Date().toISOString(), independentSessions: [a.sessionId, b.sessionId], ratings: enriched,
    counts: { branches: counts(book.branches, "branch"), subtopics: counts(book.topics, "topic"),
      roles: counts(book.roles, "role"), eligibility: counts(book.eligibility, "eligibility"),
      eligibilityUnassessed: enriched.filter(r => r.eligibility == null).length },
    note: "Consensus classifications are not inputs to the pre-reconciliation agreement statistics." };
}
