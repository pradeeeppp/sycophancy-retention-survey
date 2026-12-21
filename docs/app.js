import {
  SITE, clone, blankRating, validateRating, makeExport, validateExport, validatePair,
  analyze, differences, dimensions, pct, fixed, csv, ratingsCsv, agreementCsv, matricesCsv,
  reportMarkdown, reportLatex, consensusExport,
} from "./core.mjs";

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const selected = (a, b) => a === b ? " selected" : "";
const checked = value => value ? " checked" : "";
const now = () => new Date().toISOString();
const STORAGE = "agreeing-review-desk-v1";
const defaultAnalysis = () => ({ pair: [null, null], resolutions: {}, drafts: {}, selected: null });
let corpus, book, papers, workspace = null, analysis = defaultAnalysis(), report = null;
let activePaper, query = "", filter = "all", toastTimer;
let blockedStorage = false, staleStorage = false;

function warn(message) {
  $("#storage-warning").hidden = false;
  $("#storage-warning").textContent = message;
}
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 6500);
}
function save() {
  if (blockedStorage || staleStorage) return;
  try {
    localStorage.setItem(STORAGE, JSON.stringify({ workspace, analysis, activePaper, savedAt: now() }));
    const status = $("#save-status");
    if (status) status.textContent = "Saved in this browser";
  } catch {
    blockedStorage = true;
    warn("Browser storage is unavailable or full. Your current work is only in memory: download a JSON backup before closing this page.");
  }
}
function download(name, content, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function jsonDownload(name, data) { download(name, JSON.stringify(data, null, 2) + "\n"); }
function label(list, value) { return list.find(v => v.id === value)?.label || value || "Unassessed"; }
function rating(id = activePaper) { return workspace?.ratings[id] || blankRating(id); }
function completed() { return corpus.papers.filter(p => rating(p.id).status === "complete").length; }
function metric(id) { return report.metrics.find(m => m.id === id); }
function safeUrl(url) { return /^https:\/\//.test(url) ? esc(url) : "#"; }

function options(list, value, placeholder = "Choose…") {
  return `<option value="">${esc(placeholder)}</option>` +
    list.map(v => `<option value="${esc(v.id)}"${selected(value, v.id)}>${esc(v.label)}</option>`).join("");
}
function selectField(field, title, list, value, hint = "", placeholder = "Choose…") {
  return `<label class="field"><span>${esc(title)}</span><select name="${esc(field)}">${options(list, value, placeholder)}</select>${hint ? `<small class="hint">${esc(hint)}</small>` : ""}</label>`;
}
function choices(field, title, list, values, type = "checkbox") {
  return `<fieldset><legend>${esc(title)}</legend><div class="choices">${list.map(v =>
    `<label class="choice" title="${esc(v.description || v.label)}"><input type="${type}" name="${esc(field)}" value="${esc(v.id)}"${checked(values.includes(v.id))}><span>${esc(v.label)}</span></label>`).join("")}</div></fieldset>`;
}
function ratingFields(row) {
  const topic = book.topics.find(t => t.id === row.topic);
  return `
    <section class="form-section">
      <div class="section-label"><span class="step">01</span> Place the contribution</div>
      <label class="field"><span>Primary subtopic <span class="muted">· choose one</span></span>
        <select name="topic" required><option value="">Choose the paper’s main contribution…</option>${book.branches.map(b =>
          `<optgroup label="${esc(b.label)}">${book.topics.filter(t => t.branch === b.id).map(t =>
            `<option value="${t.id}"${selected(row.topic, t.id)}>${esc(t.label)}</option>`).join("")}</optgroup>`).join("")}</select>
        <small class="hint" data-topic-hint>${esc(topic?.description || "Choose by the central research question. A benchmark with a secondary fix can still be a susceptibility study.")}</small>
      </label>
      ${choices("role", "Study role · choose one", book.roles, [row.role], "radio")}
    </section>
    <section class="form-section">
      <div class="section-label"><span class="step">02</span> Identify the behavior</div>
      ${choices("behaviors", "Which families are directly studied? · select all that apply", book.behaviors, row.behaviors)}
      <p class="hint">Use “Adjacent background only” alone. Behavior tags can overlap; the primary contribution stays single-label.</p>
    </section>
    <section class="form-section">
      <div class="section-label"><span class="step">03</span> Leave an evidence trail</div>
      <label class="field"><span>Source locator &amp; brief rationale</span>
        <textarea name="evidence" rows="3" maxlength="20000" placeholder="For example: Sec. 3, Table 2 — the central experiment varies repeated user disagreement; the proposed fix is secondary." required>${esc(row.evidence)}</textarea>
        <small class="hint">One or two sentences is enough. Identify a page, section, table, or figure in the published full text.</small>
      </label>
      <div class="two-col tight">
        ${selectField("confidence", "Confidence in this classification", [{id:"high",label:"High — clear fit"},{id:"medium",label:"Medium — some overlap"},{id:"low",label:"Low — discuss later"}], row.confidence)}
        <div class="field"><span>Follow-up</span><label class="check-label"><input type="checkbox" name="flagged"${checked(row.flagged)}><span>Flag for later discussion</span></label><small class="hint">A flag does not prevent completing a supported judgment.</small></div>
      </div>
    </section>
    <details><summary>Optional evidence coding <span class="muted">· settings, synthesis eligibility &amp; grid cells</span></summary>
      <div class="details-body">
        <p class="hint">Agree on whether to code these dimensions before starting. Leave unassessed fields blank; blank is never counted as “no.” Add supporting locators to your rationale.</p>
        ${choices("settings", "Settings · select all that apply", book.settings, row.settings)}
        ${selectField("eligibility", "Eligibility for numerical synthesis", book.eligibility, row.eligibility,
          "A relevant fix, an untreated same-system/same-data baseline, and exact usable results are all required.", "Not assessed")}
        <div class="two-col">${book.cells.map(c => selectField(`cell:${c.id}`, c.label, book.coverage, row.cells[c.id], "", "Not assessed")).join("")}</div>
        ${selectField("correctionEvidence", "What kind of evidence supports valid correction?", book.correctionEvidence, row.correctionEvidence,
          "A bare correct suggestion is a C–D boundary case, not automatically evidence-backed cell D.", "Not assessed")}
      </div>
    </details>`;
}

function render() {
  const view = location.hash.slice(1).split("?")[0] || "review";
  document.querySelectorAll("[data-nav]").forEach(a => {
    const active = a.dataset.nav === view;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (view === "codebook") renderCodebook();
  else if (view === "agreement") renderAgreement();
  else if (view === "artifact") renderArtifact();
  else if (!workspace) renderWelcome();
  else renderReview();
}

function renderWelcome() {
  $("#main").innerHTML = `<div class="page welcome">
    <div class="welcome-top">
      <div><p class="eyebrow">A companion to the survey</p>
        <h1>Read independently.<br><em>Agree for a reason.</em></h1>
        <p class="lead">A quieter way to code the literature. One paper, a clear set of choices, and an evidence trail—then an honest measure of how your judgments align.</p>
        <div class="facts"><div><strong>76</strong><span>manuscript studies</span></div><div><strong>2</strong><span>human reviewers</span></div><div><strong>15</strong><span>contribution subtopics</span></div></div>
        <div class="inline"><span class="tag green">INDEPENDENT RATINGS</span><span class="tag">NO ACCOUNT NEEDED</span></div>
      </div>
      <section class="card start-card" aria-labelledby="start-title">
        <p class="eyebrow">Your workspace</p><h2 id="start-title">Make it your review desk.</h2>
        <form id="start-form">
          <label class="field"><span>Name or initials</span><input name="name" type="text" required maxlength="120" autocomplete="off" placeholder="e.g. Pradeep"></label>
          <label class="field"><span>Reviewer slot</span><select name="slot" required><option value="">Choose your agreed slot…</option><option value="A">Reviewer A</option><option value="B">Reviewer B</option></select></label>
          <button class="primary" type="submit">Start independent review <span aria-hidden="true">→</span></button>
          <p class="hint">Use a different device or browser profile for each person. Work saves here automatically; JSON backups let you resume elsewhere.</p>
        </form>
        <details><summary>Already started? Restore a backup</summary><input class="restore-file" data-import="restore" type="file" accept=".json,application/json" aria-label="Restore reviewer JSON backup"></details>
      </section>
    </div>
    <div class="flow">
      <div><span class="number">1</span><h3>Align on the codebook</h3><p>Read the definitions and settle the rules before either person starts the main round.</p><a href="#codebook">Open codebook →</a></div>
      <div><span class="number">2</span><h3>Code your own judgments</h3><p>Open the published paper. Choose its primary home, behavior tags and a short source-backed rationale.</p></div>
      <div><span class="number">3</span><h3>Finalize, then compare</h3><p>Exchange finalized files. See agreement and Cohen’s κ on the original independent ratings.</p></div>
      <div><span class="number">4</span><h3>Resolve &amp; report</h3><p>Discuss the differences, retain both originals, and export a manuscript-ready methods paragraph.</p></div>
    </div>
    <p class="hint">This artifact uses the 76 studies in the supplied manuscript. The older 72-study repository list is a separate inventory. <a href="#artifact">See provenance and the full paper manifest.</a></p>
  </div>`;
}

function renderReview() {
  const p = papers.get(activePaper);
  const r = rating();
  const done = completed();
  $("#main").innerHTML = `
    <div class="workspace-bar">
      <div><strong>${esc(workspace.reviewer.name)} <span class="tag green">REVIEWER ${workspace.reviewer.slot}</span></strong><br>
        <small id="save-status">${workspace.lockedAt ? "Finalized independent record · read-only" : blockedStorage ? "In-memory only · export a backup" : "Saved in this browser"}</small></div>
      <div class="actions">
        <button class="small" data-action="backup">${workspace.lockedAt ? "Download finalized JSON" : "Backup JSON ↓"}</button>
        <button class="small" data-action="ratings-csv">Ratings CSV ↓</button>
        ${workspace.lockedAt ? '<a href="#agreement" class="button primary small">Compare finalized files →</a>' : '<button class="primary small" data-action="finalize">Finalize independent ratings</button>'}
      </div>
    </div>
    <div class="desk">
      <aside class="queue" aria-label="Paper queue">
        <div class="queue-head"><strong>Your paper queue</strong><span id="queue-count">${done} / 76 complete</span></div>
        <progress value="${done}" max="76" aria-label="Review completion"></progress>
        <input id="paper-search" type="search" value="${esc(query)}" placeholder="Search title, author or citation key…" aria-label="Search papers">
        <select id="paper-filter" aria-label="Filter paper queue">${options([{id:"all",label:"All 76 papers"},{id:"remaining",label:"Not yet complete"},{id:"flagged",label:"Flagged for discussion"},{id:"complete",label:"Completed"}], filter, "Choose filter")}</select>
        <ul class="paper-list" id="paper-list"></ul>
        <p class="hint">Alphabetical order. No existing taxonomy assignments are shown.</p>
      </aside>
      <article class="review-content">
        ${workspace.lockedAt ? '<div class="notice">Your independent ratings are finalized. Keep this JSON file as the original record. Consensus decisions belong in the Agreement workspace.</div>' : ""}
        <header class="paper-header">
          <div class="inline spaced"><span class="eyebrow" style="margin:0">Paper ${corpus.papers.findIndex(v => v.id === p.id) + 1} of 76</span><span class="tag ${r.status === "complete" ? "green" : ""}" id="paper-status">${r.status === "complete" ? "COMPLETE" : "DRAFT"}</span></div>
          <h1>${esc(p.title)}</h1><p class="citation">${esc(p.citation)} <span class="tag">${p.year}</span></p>
          <div class="inline spaced"><div class="actions"><a class="button small" href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">Publication ↗</a>${p.pdf ? `<a class="button small" href="${safeUrl(p.pdf)}" target="_blank" rel="noopener noreferrer">Full text / PDF ↗</a>` : ""}<a href="#codebook" class="button quiet small">Coding guide</a></div><code>${esc(p.id)}</code></div>
        </header>
        <form id="rating-form" data-rating-form="review">
          <fieldset ${workspace.lockedAt ? "disabled" : ""} style="margin:0">${ratingFields(r)}</fieldset>
          <div class="form-footer">
            <div class="actions"><button type="button" data-action="previous">← Previous</button><button type="button" data-action="next">Next →</button></div>
            ${workspace.lockedAt ? "" : '<button type="submit" class="primary">Mark complete &amp; next unfinished →</button>'}
          </div>
          <p class="keyboard">Work in batches of 10. Drafts save as you type. <kbd>Alt</kbd> + <kbd>→</kbd> next · <kbd>Alt</kbd> + <kbd>←</kbd> previous · <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> complete.</p>
        </form>
        <details><summary>Resume this workspace on another device</summary><p class="hint">Download a JSON backup, open this same app on the other device, then restore it there. GitHub Pages does not synchronize your ratings.</p><input data-import="restore" type="file" accept=".json,application/json" aria-label="Restore reviewer backup"></details>
      </article>
    </div>`;
  renderQueue();
}

function renderQueue() {
  if (!$("#paper-list")) return;
  const filtered = corpus.papers.filter(p => {
    const r = rating(p.id);
    return `${p.title} ${p.citation} ${p.id} ${p.year}`.toLowerCase().includes(query.toLowerCase()) &&
      (filter === "all" || filter === "remaining" && r.status !== "complete" ||
        filter === "complete" && r.status === "complete" || filter === "flagged" && r.flagged);
  });
  $("#paper-list").innerHTML = filtered.map(p => {
    const r = rating(p.id);
    return `<li><button class="paper-item ${p.id === activePaper ? "active" : ""}" data-paper="${p.id}"${p.id === activePaper ? ' aria-current="true"' : ""}><span class="status-dot" aria-label="${r.status === "complete" ? "Complete" : r.flagged ? "Flagged" : "Draft"}">${r.status === "complete" ? "✓" : r.flagged ? "⚑" : "○"}</span><span><span class="paper-label">${esc(p.title)}</span><span class="sub">${p.year} · ${r.flagged ? "Flagged · " : ""}${r.status === "complete" ? "Complete" : "To review"}</span></span></button></li>`;
  }).join("") || '<li class="empty">No matching papers.</li>';
  $("#queue-count").textContent = `${completed()} / 76 complete`;
  $(".queue progress").value = completed();
}

function goPaper(id) {
  if (!papers.has(id)) return;
  activePaper = id;
  save(); renderReview();
  $(".paper-header").scrollIntoView({ block: "start", behavior: "instant" });
}
function adjacent(direction) {
  const i = corpus.papers.findIndex(p => p.id === activePaper);
  if (i + direction < 0 || i + direction >= corpus.papers.length) { toast("You’re at the end of the paper list."); return; }
  goPaper(corpus.papers[i + direction].id);
}
function completePaper() {
  if (workspace.lockedAt || staleStorage) return;
  const row = clone(rating());
  row.status = "complete"; row.updatedAt = now();
  try { validateRating(row, book, true); } catch (e) { toast(e.message); return; }
  workspace.ratings[activePaper] = row;
  workspace.history.push({ event: "complete", paperId: activePaper, at: row.updatedAt, rating: clone(row) });
  const i = corpus.papers.findIndex(p => p.id === activePaper);
  const order = [...corpus.papers.slice(i + 1), ...corpus.papers.slice(0, i)];
  const next = order.find(p => rating(p.id).status !== "complete");
  save();
  if (next) {
    goPaper(next.id);
    toast(completed() % 10 === 0 ? `${completed()} completed. Good stopping point—download a backup before a break.` : "Complete. Next unfinished paper.");
  } else { renderReview(); toast("All 76 papers are complete. Review your flags, then finalize your independent ratings."); }
}

function renderCodebook() {
  $("#main").innerHTML = `<div class="page guide">
    <p class="eyebrow">A shared protocol, independent judgments</p><h1>Give each paper a clear home.</h1>
    <p class="lead">${esc(book.rule)}</p>
    <div class="notice"><strong>Required for each study:</strong> one primary subtopic, one study role, one or more behavior tags, a source locator/rationale, and confidence. The six branches are derived automatically from the 15 subtopics. Settings, synthesis eligibility and grid coverage are optional; decide together whether to code them before starting.</div>
    <div class="actions"><a class="button primary" href="#review">Back to my review →</a><a class="button" href="./data/codebook.json" download>Codebook JSON ↓</a><a class="button" href="./protocol.md">Full protocol ↗</a></div>
    <h2 style="margin-top:35px">Primary contribution</h2>
    ${book.branches.map((b, i) => `<section class="card"><p class="eyebrow">Branch 0${i + 1}</p><h3>${esc(b.label)}</h3><p class="muted">${esc(b.description)}</p><div class="topic-list">${book.topics.filter(t => t.branch === b.id).map(t => `<div class="topic-box"><h4>${esc(t.label)}</h4><p>${esc(t.description)}</p></div>`).join("")}</div></section>`).join("")}
    <h2 style="margin-top:32px">Overlapping behavior families</h2>
    <div class="card">${book.behaviors.map(v => `<h4>${esc(v.label)}</h4><p class="muted">${esc(v.description)}</p>`).join("")}</div>
    <h2>Study roles</h2><div class="card">${book.roles.map(v => `<h4>${esc(v.label)}</h4><p class="muted">${esc(v.description)}</p>`).join("")}</div>
    <h2>When a paper sits on a boundary</h2><ol>${book.tieBreakers.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
    <h2>Optional numerical-synthesis eligibility</h2><div class="card">${book.eligibility.map(v => `<h4>${esc(v.label)}</h4><p class="muted">${esc(v.description)}</p>`).join("")}</div>
    <p class="notice">The existing “consistent / mixed / little-or-no improvement” labels are computed from extracted numerical comparisons. They are not subjective taxonomy choices and are not rated in this app. Verifying those labels requires checking the underlying extraction sheet.</p>
  </div>`;
}

function renderAgreement() {
  if (workspace && !workspace.lockedAt) {
    $("#main").innerHTML = `<div class="page prose"><p class="eyebrow">Independent first, together second</p><h1>Finish your own ratings first.</h1><p class="lead">You have completed ${completed()} of 76 papers. Finalize this reviewer workspace before opening another reviewer’s judgments.</p><p class="notice">A coordinator who is not coding can use this page in a separate browser profile. The two raters should each keep their own workspace.</p><a class="button primary" href="#review">Return to my review →</a></div>`;
    return;
  }
  $("#main").innerHTML = `<div class="page">
    <p class="eyebrow">Agreement before reconciliation</p><h1>Bring the two readings together.</h1>
    <p class="lead">Load both finalized JSON files. Original judgments remain intact; consensus is recorded separately.</p>
    <div class="upload-grid">${["A", "B"].map((slot, i) => `<section class="upload-card">
      <span class="tag ${analysis.pair[i] ? "green" : ""}">REVIEWER ${slot}</span>
      <h3 style="margin-top:12px">${analysis.pair[i] ? esc(analysis.pair[i].reviewer.name) : `Independent ratings ${slot}`}</h3>
      <p>${analysis.pair[i] ? `76 finalized records · ${esc(analysis.pair[i].lockedAt.slice(0, 10))}` : "All 76 core classifications must be complete and finalized."}</p>
      <input type="file" data-import="pair-${slot}" accept=".json,application/json" aria-label="Load Reviewer ${slot} finalized JSON">
    </section>`).join("")}</div>
    <details><summary>Restore an agreement-workspace backup</summary><input data-import="analysis" type="file" accept=".json,application/json" aria-label="Restore agreement workspace JSON"></details>
    ${report ? agreementBody() : '<div class="empty"><strong>Your results will appear here.</strong><br>No agreement values are calculated until two valid, distinct reviewer files are loaded.</div>'}
  </div>`;
  if (report) { renderMatrix("branch"); renderResolution(); }
}

function agreementBody() {
  const branch = metric("branch"), topic = metric("topic");
  const resolved = report.conflicts.filter(c => analysis.resolutions[c.paperId]).length;
  return `
    <div class="inline spaced" style="margin-top:30px"><span class="tag green">PRE-RECONCILIATION · ${report.n} PAIRED STUDIES</span><span class="hint">Frozen corpus · ${esc(corpus.id)}</span></div>
    <div class="metrics">
      <div class="metric"><span class="metric-label">Primary branch agreement</span><span class="value">${pct(branch.observed)}</span><p>${branch.agreements} of ${branch.n} papers · 6 branches</p></div>
      <div class="metric"><span class="metric-label">Primary branch · Cohen’s κ</span><span class="value">${fixed(branch.kappa)}</span><p>${branch.ci?.low != null ? `95% CI ${fixed(branch.ci.low)} to ${fixed(branch.ci.high)}` : esc(branch.reason || branch.ci?.reason || "Interval not estimable")}</p></div>
      <div class="metric"><span class="metric-label">Subtopic agreement</span><span class="value">${pct(topic.observed)}</span><p>κ ${fixed(topic.kappa)} · ${topic.agreements}/${topic.n} exact matches</p></div>
      <div class="metric"><span class="metric-label">Papers needing reconciliation</span><span class="value">${report.conflicts.length}</span><p>${resolved} resolved · any differing classification field</p></div>
    </div>
    <details><summary>How these statistics are calculated</summary><div class="details-body"><p class="muted">${esc(report.method)}</p><p class="hint">κ = (observed agreement − expected agreement) / (1 − expected agreement), using each reviewer’s marginal category frequencies. A constant identical category yields undefined κ, even with 100% agreement. Inspect prevalence and contingency counts; there is no automatic “pass” threshold.</p></div></details>
    <div class="table-scroll"><table><caption>All fields, using their own paired denominators. “Unclear” and unassessed optional fields are excluded.</caption><thead><tr><th>Classification dimension</th><th>Paired n</th><th>Agreement</th><th>Cohen’s κ</th><th>Missing A / B</th></tr></thead><tbody>
      ${report.metrics.map(m => `<tr><td>${esc(m.label)}</td><td class="numeric">${m.n} / ${m.total}</td><td class="numeric">${m.n ? `${m.agreements}/${m.n} · ${pct(m.observed)}` : "—"}</td><td class="numeric" title="${esc(m.reason || "")}">${fixed(m.kappa)}</td><td class="numeric">${m.missingA} / ${m.missingB}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="hint">Behavior-family exact-set agreement: ${report.behaviorSets.agreements}/${report.n} (${pct(report.behaviorSets.exactAgreement)}). Mean Jaccard overlap: ${fixed(report.behaviorSets.meanJaccard)}. No pooled κ across unrelated fields.</p>
    ${report.sensitivity ? `<div class="notice warning"><strong>Calibration sensitivity</strong><br>${report.calibrationIds.length} studies were declared as discussed during calibration. Excluding their union: ${report.sensitivity.slice(0, 3).map(m => `${esc(m.label)} n=${m.n}, agreement ${pct(m.observed)}, κ=${fixed(m.kappa)}`).join("; ")}. The full report retains both estimates.</div>` : ""}
    <details><summary>Reviewer disclosures</summary><div class="evidence-pair">${report.reviewers.map(r => `<div class="card"><h3>Reviewer ${r.slot}: ${esc(r.name)}</h3><p class="hint">Prior exposure to manuscript categories: ${esc(r.exposure)}.</p><p class="pre-wrap">${esc(r.assistance)}</p><p class="hint">Calibration IDs: ${esc(r.calibrationIds.join(", ") || "none declared")}<br>${esc(r.calibrationNote)}</p></div>`).join("")}</div></details>
    <section style="margin-top:30px"><h2>Where the judgments differ</h2><label class="field"><span>Contingency table · rows A, columns B</span><select id="matrix-dimension">${options(report.metrics.map(m => ({id:m.id,label:m.label})), "branch")}</select></label><div id="matrix"></div></section>
    <div class="export-bar"><h3>Export the reproducible record</h3><div class="actions">
      <button class="small primary" data-action="analysis-backup">Workspace backup JSON ↓</button>
      <button class="small" data-action="report-md">Report .md ↓</button><button class="small" data-action="report-tex">Overleaf .tex ↓</button>
      <button class="small" data-action="agreement-csv">Statistics CSV ↓</button><button class="small" data-action="matrices-csv">Contingency CSV ↓</button>
      <button class="small" data-action="paired-csv">Paired ratings CSV ↓</button><button class="small" data-action="conflicts-csv">Disagreements CSV ↓</button>
    </div><p class="hint">The backup contains both original files, disclosures, and consensus work. Downloads are local; nothing is uploaded to GitHub.</p></div>
    <section class="resolution" id="reconciliation"><h2>Discuss the differences. Keep the originals.</h2>
      <p class="muted">Record the final classification and why it was chosen. Saving a consensus decision never changes the agreement statistics.</p>
      ${report.conflicts.length ? `<label class="field"><span>Paper to reconcile</span><select id="resolution-paper">${report.conflicts.map(c => `<option value="${c.paperId}"${selected(analysis.selected, c.paperId)}>${analysis.resolutions[c.paperId] ? "✓ " : ""}${esc(papers.get(c.paperId).title)}</option>`).join("")}</select></label><div id="resolution-body"></div>` : '<div class="notice">No classification disagreements in the loaded files. You can export the agreed dataset directly.</div>'}
      <div class="actions" style="margin-top:20px"><button class="primary" data-action="consensus"${resolved !== report.conflicts.length ? " disabled" : ""}>Export final consensus JSON ↓</button><span class="hint">${resolved}/${report.conflicts.length} differing papers resolved</span></div>
    </section>`;
}

function renderMatrix(id) {
  const m = metric(id);
  if (!m || !$("#matrix")) return;
  const labels = m.labels.filter(v => m.countsA[v] || m.countsB[v]);
  $("#matrix").innerHTML = m.n ? `<div class="table-scroll"><table class="matrix"><caption>${esc(m.label)} · ${m.n} complete pairs · empty categories hidden</caption><thead><tr><th>A ↓ / B →</th>${labels.map(v => `<th>${esc(label(m.choices, v))}</th>`).join("")}<th>Total A</th></tr></thead><tbody>${labels.map(a => `<tr><th>${esc(label(m.choices, a))}</th>${labels.map(b => `<td class="${a === b ? "diagonal" : ""}">${m.matrix[m.labels.indexOf(a)][m.labels.indexOf(b)]}</td>`).join("")}<td>${m.countsA[a]}</td></tr>`).join("")}<tr><th>Total B</th>${labels.map(b => `<td>${m.countsB[b]}</td>`).join("")}<td>${m.n}</td></tr></tbody></table></div>` : '<p class="notice">No paired assessed ratings for this dimension.</p>';
}
function prettyField(field, value) {
  if (value == null || Array.isArray(value) && !value.length) return "Unassessed";
  const choices = { topic: book.topics, role: book.roles, behaviors: book.behaviors, settings: book.settings,
    eligibility: book.eligibility, correctionEvidence: book.correctionEvidence };
  const list = field.startsWith("cell:") ? book.coverage : choices[field] || [];
  return Array.isArray(value) ? value.map(v => label(list, v)).join("; ") : label(list, value);
}
function pairRows(id) { return analysis.pair.map(data => data.ratings.find(r => r.paperId === id)); }
function renderResolution() {
  if (!report?.conflicts.length || !$("#resolution-body")) return;
  if (!report.conflicts.some(c => c.paperId === analysis.selected)) {
    analysis.selected = report.conflicts.find(c => !analysis.resolutions[c.paperId])?.paperId || report.conflicts[0].paperId;
  }
  $("#resolution-paper").value = analysis.selected;
  const id = analysis.selected;
  const conflict = report.conflicts.find(c => c.paperId === id);
  const [a, b] = pairRows(id);
  const saved = analysis.resolutions[id];
  const draft = analysis.drafts[id] || clone(saved || { rating: a, note: "" });
  analysis.drafts[id] = draft;
  $("#resolution-body").innerHTML = `
    <div class="table-scroll"><table><thead><tr><th>Field</th><th>Reviewer A</th><th>Reviewer B</th></tr></thead><tbody>${conflict.fields.map(f => `<tr><td>${esc(f.label)}</td><td>${esc(prettyField(f.id, f.a))}</td><td>${esc(prettyField(f.id, f.b))}</td></tr>`).join("")}</tbody></table></div>
    <div class="evidence-pair"><blockquote><strong>A · ${esc(analysis.pair[0].reviewer.name)}</strong>${esc(a.evidence)}</blockquote><blockquote><strong>B · ${esc(analysis.pair[1].reviewer.name)}</strong>${esc(b.evidence)}</blockquote></div>
    <div class="inline spaced"><a class="button small" href="${safeUrl(papers.get(id).url)}" target="_blank" rel="noopener noreferrer">Reopen source ↗</a><div class="actions"><button class="small" data-action="take-A">Use A’s codes</button><button class="small" data-action="take-B">Use B’s codes</button></div></div>
    <form id="consensus-form" class="resolution-editor" data-rating-form="consensus">
      <p class="notice ${saved ? "" : "warning"}">${saved ? "A consensus decision is recorded. Changes below become a new saved decision only when you click Save." : "Unsaved consensus draft, initially copied from A. Inspect every difference, edit if needed, and record the shared reason before saving."}</p>
      ${ratingFields(draft.rating)}
      <label class="field" style="margin-top:20px"><span>Shared resolution rationale · required</span><textarea name="resolutionNote" rows="3" maxlength="20000" required placeholder="Which source evidence and codebook rule resolved the disagreement?">${esc(draft.note)}</textarea></label>
      <button type="submit" class="primary">Save consensus &amp; next unresolved →</button>
    </form>`;
}

function renderArtifact() {
  $("#main").innerHTML = `<div class="page prose">
    <p class="eyebrow">Open research artifact</p><h1>A link you can keep in the paper.</h1>
    <p class="lead">The frozen corpus, coding rules and review software live together. Reviewer judgments are created by people and stored separately.</p>
    <a class="artifact-link" href="${SITE}">${SITE}</a>
    <div class="actions"><a class="button primary" href="./data/corpus.csv" download>76-study manifest CSV ↓</a><a class="button" href="./data/corpus.json" download>Manifest JSON ↓</a><a class="button" href="./manuscript-template.tex" download>Methods template .tex ↓</a><a class="button" href="https://github.com/pradeeeppp/sycophancy-retention-survey/tree/main/docs" target="_blank" rel="noopener noreferrer">Source &amp; protocol ↗</a></div>
    <h2 style="margin-top:35px">What this version covers</h2>
    <ul><li><strong>76 studies</strong> from the supplied manuscript, including its eight background placements. Every record uses the manuscript’s citation key.</li>
      <li>The repository’s older reading list has 72 entries. This manifest also includes <em>BrokenMath</em>, <em>Sycophancy Towards Researchers</em>, <em>Unveiling the Ignorance of MLLMs</em>, and <em>Words or Vision</em>, which appear in the manuscript and repository supplemental records.</li>
      <li>Metadata provenance: repository snapshot <code>${esc(corpus.sourceCommit.slice(0, 12))}</code>, mapped to the author-selected manuscript set. This is a transcription, not a fresh full-text or publisher-verification audit.</li>
      <li>Core decisions: primary subtopic, derived branch, study role and overlapping behavior families. Optional decisions: settings, synthesis eligibility and grid coverage.</li>
      <li>Original labels are blank. The app does not supply suggested codes or auto-rate studies.</li></ul>
    <h2>Use it with a co-reviewer</h2>
    <ol><li>Read the <a href="#codebook">same codebook</a>. Agree on optional fields and any calibration procedure. Freeze the version before the main round.</li>
      <li>Use separate devices or browser profiles, and agree who is A and B. Open the published paper, make each judgment independently, and record a locator and rationale.</li>
      <li>Download JSON backups regularly. Autosave is browser-local; clearing site data removes it. Restore the backup to move devices.</li>
      <li>After both sets are complete, finalize each. Disclose prior exposure to manuscript labels, tool assistance, and any papers discussed during calibration.</li>
      <li>Exchange finalized JSON files. A coordinator loads both on the <a href="#agreement">Agreement</a> page, exports the original agreement report, and records consensus separately.</li>
      <li>Publish the reviewer-approved, appropriately de-identified ratings and reconciliation record in a versioned release if you want readers to reproduce the reported values. The live app alone does not contain your completed data.</li></ol>
    <h2>Writing it up accurately</h2>
    <p>Use the generated Overleaf paragraph only after the real coding round. Until then, the downloadable template uses future tense. Describe this as a <strong>post hoc independent classification check</strong> if it occurs after your draft was assembled. Prior exposure to existing categories should be disclosed; the app’s separate workspaces do not erase that exposure.</p>
    <p class="notice">Classification agreement does not establish the accuracy of the 41-study numerical extraction or the “consistent / mixed / little-or-no improvement” labels. Those require their own extraction audit. No human ratings or agreement findings have been prepopulated.</p>
    <p>For the final paper, cite both this stable app URL and a frozen repository release or archival DOI. Preserve the exact codebook and corpus used by the reviewers; update their version IDs if the protocol changes.</p>
    <details><summary>All 76 included study records</summary><ol class="bibliography">${corpus.papers.map(p => `<li><a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.title)}</a> (${p.year})<br><code>${esc(p.id)}</code></li>`).join("")}</ol></details>
    <h2 style="margin-top:30px">Storage &amp; reproducibility</h2>
    <p>This is a static, local-first application: no account, analytics or ratings backend. Review and comparison files stay in the browser until you download them; you exchange files yourselves. Source links open external publication sites. A finalized file is a workflow record, not a cryptographic proof of independent authorship.</p>
    <p class="hint">Software: repository MIT license. Linked papers retain their publishers’ licenses. <a href="./protocol.md">Detailed protocol</a> · <a href="./README.md">Run locally and reproduce statistics</a>.</p>
  </div>`;
}

function openFinalize() {
  if (completed() !== corpus.papers.length) { toast(`Complete all 76 papers first (${completed()} currently complete).`); return; }
  const r = workspace.reviewer;
  $("#modal-root").innerHTML = `<dialog id="finalize-dialog" aria-labelledby="finalize-title">
    <form id="finalize-form"><p class="eyebrow">Freeze the independent record</p><h2 id="finalize-title">Ready to compare?</h2>
      <p>All 76 core classifications are complete. Finalizing makes this workspace read-only and downloads the original ratings. Record later consensus in Agreement.</p>
      ${selectField("exposure", "Had you seen the manuscript’s existing paper assignments?", [{id:"no",label:"No"},{id:"yes",label:"Yes"},{id:"unsure",label:"Unsure"}], r.exposure)}
      <label class="field"><span>AI/tool assistance used for these judgments</span><textarea name="assistance" required rows="2" placeholder="Describe any assistance (including existing AI-written study notes), or explicitly write “None”.">${esc(r.assistance)}</textarea></label>
      <label class="field"><span>Included papers discussed during calibration · if any</span><textarea name="calibrationIds" rows="2" placeholder="Comma-separated citation keys, e.g. hong2025measuring, li2025vlms">${esc(r.calibrationIds.join(", "))}</textarea><small class="hint">The report also calculates a sensitivity estimate excluding the union of both reviewers’ declared calibration papers.</small></label>
      <label class="field"><span>Calibration procedure / other independence context</span><textarea name="calibrationNote" rows="2" placeholder="Describe any pilot discussion and whether those papers were re-coded after the codebook was frozen.">${esc(r.calibrationNote)}</textarea></label>
      <label class="check-label"><input type="checkbox" name="attestation" required><span>I personally checked the full-text evidence and made these classifications before viewing the other reviewer’s current-round ratings. The disclosures above describe my prior exposure and assistance.</span></label>
      <p id="finalize-error" class="modal-error" role="alert"></p>
      <div class="modal-actions"><button type="button" data-action="close-modal">Keep reviewing</button><button type="submit" class="primary">Finalize &amp; download JSON</button></div>
    </form></dialog>`;
  $("#finalize-dialog").showModal();
}

function changeRating(target) {
  const form = target.closest("[data-rating-form]");
  if (!form || !target.name || staleStorage) return;
  const mode = form.dataset.ratingForm;
  if (mode === "review" && workspace.lockedAt) return;
  const draft = mode === "consensus" ? analysis.drafts[analysis.selected] : null;
  const row = mode === "review" ? clone(rating()) : draft.rating;
  const name = target.name;
  if (name === "resolutionNote") {
    draft.note = target.value; save(); return;
  }
  if (["behaviors", "settings"].includes(name)) {
    if (target.checked && target.value === "background") {
      form.querySelectorAll(`input[name="${name}"]`).forEach(el => { el.checked = el.value === "background"; });
    } else if (target.checked) {
      form.querySelector(`input[name="${name}"][value="background"]`).checked = false;
    }
    row[name] = [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(el => el.value);
  } else if (name.startsWith("cell:")) row.cells[name.slice(5)] = target.value || null;
  else if (name === "flagged") row.flagged = target.checked;
  else if (["topic", "role", "confidence", "eligibility", "correctionEvidence"].includes(name)) row[name] = target.value || null;
  else if (name === "evidence") row.evidence = target.value;
  else return;
  if (name === "topic") form.querySelector("[data-topic-hint]").textContent = book.topics.find(t => t.id === row.topic)?.description || "Choose the central contribution.";
  if (mode === "review") {
    if (row.status === "complete") workspace.history.push({ event: "reopened", paperId: activePaper, at: now() });
    row.status = "draft"; row.updatedAt = now();
    workspace.ratings[activePaper] = row;
    $("#paper-status").textContent = "DRAFT"; $("#paper-status").className = "tag";
    renderQueue();
  }
  save();
}

function restoreWorkspace(data) {
  const validated = validateExport(data, corpus, book);
  if ((workspace || analysis.pair.some(Boolean)) &&
    !confirm("Replace this browser’s reviewer workspace and clear its comparison workspace? Download any current JSON backups first if you need to retain them.")) return;
  workspace = {
    reviewer: validated.reviewer, ratings: Object.fromEntries(validated.ratings.map(r => [r.paperId, r])),
    sessionId: validated.sessionId, startedAt: validated.startedAt, lockedAt: validated.lockedAt,
    attestation: validated.attestation, history: validated.history,
  };
  analysis = defaultAnalysis(); report = null;
  activePaper = corpus.papers.find(p => rating(p.id).status !== "complete")?.id || corpus.papers[0].id;
  save(); location.hash = "review"; render(); toast("Reviewer workspace restored; comparison workspace is empty.");
}
function checkAnalysisBundle(data) {
  if (data?.schema !== "paper-review-comparison/1") throw new Error("Expected an agreement-workspace backup.");
  const pair = validatePair(...data.pair, corpus, book);
  const resolutionMap = data.resolutions || {};
  const valid = new Set(analyze(...pair, corpus, book).conflicts.map(c => c.paperId));
  for (const [id, result] of Object.entries(resolutionMap)) {
    if (!valid.has(id) || result?.rating?.paperId !== id || !result.note?.trim() || result.note.length > 20000 || !Number.isFinite(Date.parse(result.resolvedAt))) throw new Error("Invalid consensus record in backup.");
    validateRating(result.rating, book, true);
  }
  const drafts = data.drafts || {};
  for (const [id, draft] of Object.entries(drafts)) {
    if (!valid.has(id) || draft.rating?.paperId !== id || typeof draft.note !== "string") throw new Error("Invalid unfinished consensus draft.");
    validateRating({ ...draft.rating, status: "draft" }, book);
  }
  return { pair, resolutions: clone(resolutionMap), drafts: clone(drafts), selected: data.selected || null };
}
async function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("File is larger than 5 MB. Choose a review JSON export.");
    const data = JSON.parse(await file.text());
    const mode = input.dataset.import;
    if (mode === "restore") { restoreWorkspace(data); return; }
    if (workspace && !workspace.lockedAt) throw new Error("Finalize your own ratings before comparing.");
    if (mode === "analysis") {
      const loaded = checkAnalysisBundle(data);
      if (report && !confirm("Replace the comparison workspace? Export the current workspace backup first if needed.")) return;
      analysis = loaded;
    } else {
      const slot = mode.slice(-1);
      const valid = validateExport(data, corpus, book, true);
      if (valid.reviewer.slot !== slot) throw new Error(`This file belongs to Reviewer ${valid.reviewer.slot}. Use that upload box.`);
      const nextPair = clone(analysis.pair);
      nextPair[slot === "A" ? 0 : 1] = valid;
      if (nextPair.every(Boolean)) validatePair(...nextPair, corpus, book);
      if (Object.keys(analysis.resolutions).length && !confirm("Changing an input starts a fresh reconciliation. Download the workspace backup first if needed.")) return;
      analysis = { ...defaultAnalysis(), pair: nextPair };
    }
    report = analysis.pair.every(Boolean) ? analyze(...analysis.pair, corpus, book) : null;
    save(); renderAgreement(); toast("Finalized ratings loaded.");
  } catch (e) { toast(`Import stopped: ${e.message}`); }
  finally { input.value = ""; }
}

function backup() {
  if (!workspace) return;
  const data = makeExport(workspace, corpus, book);
  jsonDownload(`reviewer-${workspace.reviewer.slot}-${workspace.lockedAt ? "FINAL" : "draft"}-${now().slice(0, 10)}.json`, data);
}
function pairedCsv() {
  const dims = dimensions(book);
  return csv([["paper_id", "title", ...dims.flatMap(d => [`${d.id}_A`, `${d.id}_B`]), "evidence_A", "evidence_B"],
    ...corpus.papers.map(p => {
      const [a, b] = pairRows(p.id);
      return [p.id, p.title, ...dims.flatMap(d => [d.get(a), d.get(b)]), a.evidence, b.evidence];
    })]);
}
function conflictsCsv() {
  return csv([["paper_id", "title", "field", "reviewer_A", "reviewer_B", "consensus", "resolution_note", "resolved_at"],
    ...report.conflicts.flatMap(c => c.fields.map(f => {
      const saved = analysis.resolutions[c.paperId];
      const value = saved ? f.id.startsWith("cell:") ? saved.rating.cells[f.id.slice(5)] : saved.rating[f.id] : null;
      return [c.paperId, papers.get(c.paperId).title, f.label, prettyField(f.id, f.a), prettyField(f.id, f.b),
        saved ? prettyField(f.id, value) : "", saved?.note, saved?.resolvedAt];
    }))]);
}
function action(name) {
  if (name === "backup") backup();
  else if (name === "ratings-csv") download(`reviewer-${workspace.reviewer.slot}-ratings.csv`, ratingsCsv(makeExport(workspace, corpus, book), corpus), "text/csv;charset=utf-8");
  else if (name === "previous") adjacent(-1);
  else if (name === "next") adjacent(1);
  else if (name === "finalize") openFinalize();
  else if (name === "close-modal") $("#finalize-dialog").close();
  else if (name === "take-A" || name === "take-B") {
    const row = pairRows(analysis.selected)[name === "take-A" ? 0 : 1];
    analysis.drafts[analysis.selected] = { rating: clone(row), note: analysis.drafts[analysis.selected]?.note || "" };
    save(); renderResolution();
  } else if (name === "analysis-backup") {
    jsonDownload("agreement-workspace.json", { schema: "paper-review-comparison/1", corpusId: corpus.id, codebookId: book.id,
      exportedAt: now(), pair: analysis.pair, resolutions: analysis.resolutions,
      drafts: analysis.drafts, selected: analysis.selected, report });
  } else if (name === "report-md") download("independent-agreement-report.md", reportMarkdown(report, analysis.resolutions), "text/markdown;charset=utf-8");
  else if (name === "report-tex") download("independent-agreement-methods.tex", reportLatex(report, analysis.resolutions), "text/plain;charset=utf-8");
  else if (name === "agreement-csv") download("agreement-statistics.csv", agreementCsv(report), "text/csv;charset=utf-8");
  else if (name === "matrices-csv") download("agreement-contingencies.csv", matricesCsv(report), "text/csv;charset=utf-8");
  else if (name === "paired-csv") download("independent-paired-ratings.csv", pairedCsv(), "text/csv;charset=utf-8");
  else if (name === "conflicts-csv") download("classification-disagreements.csv", conflictsCsv(), "text/csv;charset=utf-8");
  else if (name === "consensus") jsonDownload("consensus-classifications.json", consensusExport(analysis.pair, analysis.resolutions, corpus, book));
}

document.addEventListener("click", event => {
  const paper = event.target.closest("[data-paper]");
  if (paper) { goPaper(paper.dataset.paper); return; }
  const button = event.target.closest("[data-action]");
  if (button) {
    event.preventDefault();
    try { action(button.dataset.action); } catch (e) { toast(e.message); }
  }
});
document.addEventListener("input", event => {
  if (event.target.id === "paper-search") { query = event.target.value; renderQueue(); return; }
  if (event.target.matches("textarea,input[type=text]")) changeRating(event.target);
});
document.addEventListener("change", event => {
  const target = event.target;
  if (target.matches("[data-import]")) { importFile(target); return; }
  if (target.id === "paper-filter") { filter = target.value || "all"; renderQueue(); return; }
  if (target.id === "matrix-dimension") { renderMatrix(target.value); return; }
  if (target.id === "resolution-paper") { analysis.selected = target.value; save(); renderResolution(); return; }
  if (target.matches("select,input[type=radio],input[type=checkbox]")) changeRating(target);
});
document.addEventListener("submit", event => {
  const form = event.target;
  if (!["start-form", "rating-form", "finalize-form", "consensus-form"].includes(form.id)) return;
  event.preventDefault();
  if (staleStorage) { toast("Another tab changed this workspace. Reload this page before editing."); return; }
  if (form.id === "start-form") {
    const data = new FormData(form);
    const name = data.get("name").trim();
    if (!name || !["A", "B"].includes(data.get("slot"))) return;
    if (analysis.pair.some(Boolean) && !confirm("Starting an independent reviewer workspace clears this browser’s comparison workspace. Export its backup first if you need to retain it.")) return;
    workspace = { sessionId: crypto.randomUUID(), startedAt: now(), lockedAt: null, attestation: false,
      reviewer: { slot: data.get("slot"), name, exposure: null, assistance: "", calibrationIds: [], calibrationNote: "" },
      ratings: {}, history: [] };
    analysis = defaultAnalysis(); report = null;
    save(); renderReview();
  } else if (form.id === "rating-form") completePaper();
  else if (form.id === "finalize-form") {
    const data = new FormData(form);
    const next = clone(workspace);
    next.reviewer.exposure = data.get("exposure") || null;
    next.reviewer.assistance = data.get("assistance").trim();
    next.reviewer.calibrationIds = data.get("calibrationIds").split(/[\s,;]+/).filter(Boolean);
    next.reviewer.calibrationNote = data.get("calibrationNote").trim();
    next.lockedAt = now(); next.attestation = data.get("attestation") === "on";
    try {
      validateExport(makeExport(next, corpus, book), corpus, book, true);
      workspace = next;
      workspace.history.push({ event: "finalized", at: workspace.lockedAt });
      save(); backup(); $("#finalize-dialog").close(); renderReview(); toast("Independent ratings finalized. Share the downloaded JSON with your co-reviewer.");
    } catch (e) { $("#finalize-error").textContent = e.message; }
  } else if (form.id === "consensus-form") {
    try {
      const draft = clone(analysis.drafts[analysis.selected]);
      draft.rating.status = "complete"; draft.rating.updatedAt = now();
      validateRating(draft.rating, book, true);
      if (!draft.note.trim()) throw new Error("Record the shared reason for this consensus decision.");
      draft.resolvedAt = now();
      analysis.resolutions[analysis.selected] = draft;
      delete analysis.drafts[analysis.selected];
      const next = report.conflicts.find(c => !analysis.resolutions[c.paperId]);
      if (next) analysis.selected = next.paperId;
      save(); renderAgreement();
      $("#reconciliation").scrollIntoView({ block: "start", behavior: "instant" });
      toast(next ? "Consensus saved. Original ratings and agreement statistics are unchanged." : "All classification differences resolved. Export the consensus dataset and workspace backup.");
    } catch (e) { toast(e.message); }
  }
});
document.addEventListener("keydown", event => {
  if (!$("#rating-form") || $("dialog[open]")) return;
  if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); adjacent(1); }
  if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); adjacent(-1); }
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !workspace.lockedAt) { event.preventDefault(); completePaper(); }
});
window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });
window.addEventListener("storage", event => {
  if (event.key === STORAGE) {
    staleStorage = true;
    warn("Another tab changed this workspace. Reload this page before continuing; editing here is paused to prevent overwriting newer work.");
    document.querySelectorAll("form input,form select,form textarea,form button").forEach(el => { el.disabled = true; });
  }
});

async function init() {
  try {
    [corpus, book] = await Promise.all(["./data/corpus.json", "./data/codebook.json"].map(async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load ${url} (${response.status}).`);
      return response.json();
    }));
    papers = new Map(corpus.papers.map(p => [p.id, p]));
    activePaper = corpus.papers[0].id;
    let raw;
    try { raw = localStorage.getItem(STORAGE); }
    catch { blockedStorage = true; warn("Browser storage is unavailable. Keep this tab open and use JSON backups to preserve your work."); }
    if (raw) {
      try {
        const stored = JSON.parse(raw);
        if (stored.workspace) {
          validateExport(makeExport(stored.workspace, corpus, book), corpus, book);
          workspace = stored.workspace;
        }
        if (stored.analysis?.pair?.some(Boolean)) {
          const pair = stored.analysis.pair.map(p => p ? validateExport(p, corpus, book, true) : null);
          if (pair.every(Boolean)) {
            analysis = checkAnalysisBundle({ ...stored.analysis, schema: "paper-review-comparison/1", pair });
            report = analyze(...pair, corpus, book);
          } else analysis.pair = pair;
        }
        if (papers.has(stored.activePaper)) activePaper = stored.activePaper;
      } catch (error) {
        blockedStorage = true;
        warn(`Saved data could not be safely restored: ${error.message} Existing storage has not been overwritten. Download the recovery file below and restore a valid backup.`);
        $("#storage-warning").insertAdjacentHTML("beforeend", ' <button id="recover-storage" class="small">Download saved-data recovery file</button>');
        $("#recover-storage").onclick = () => download("review-desk-recovery.json", raw);
      }
    }
    render();
  } catch (e) {
    $("#main").innerHTML = `<div class="page"><h1>The desk couldn’t load.</h1><p>${esc(e.message)}</p><p>Open the hosted GitHub Pages link, or serve this folder using the local-server instructions in README.md. ES modules and JSON loading need an HTTP server.</p></div>`;
  }
}
init();
