import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  blankRating, validateRating, makeExport, validateExport, validatePair, nominalAgreement,
  bootstrapKappa, analyze, differences, consensusExport, csv, latexEscape,
  reportMarkdown, reportLatex, ratingsCsv,
} from "../docs/core.mjs";

const corpus = JSON.parse(readFileSync(new URL("../docs/data/corpus.json", import.meta.url), "utf8"));
const book = JSON.parse(readFileSync(new URL("../docs/data/codebook.json", import.meta.url), "utf8"));
const stamp = "2026-12-20T10:00:00.000Z";
function fixture(slot = "A") {
  const ratings = Object.fromEntries(corpus.papers.map((p, i) => [p.id, {
    ...blankRating(p.id), status: "complete", topic: book.topics[i % book.topics.length].id,
    role: "research", behaviors: ["sycophancy"], confidence: "high",
    evidence: "SYNTHETIC TEST ONLY: Section 3, Table 1.", updatedAt: stamp,
  }]));
  return makeExport({
    sessionId: `synthetic-${slot}`, startedAt: stamp, lockedAt: stamp, attestation: true, history: [],
    reviewer: { slot, name: `SYNTHETIC ${slot}`, exposure: "no", assistance: "Synthetic test, not human ratings.",
      calibrationIds: [], calibrationNote: "" }, ratings,
  }, corpus, book);
}
const approx = (x, y, epsilon = 1e-10) => assert.ok(Math.abs(x - y) < epsilon, `${x} != ${y}`);

test("manifest is exactly the 76 manuscript studies with unique IDs/URLs and no existing labels", () => {
  assert.equal(corpus.papers.length, 76);
  assert.equal(new Set(corpus.papers.map(p => p.id)).size, 76);
  assert.equal(new Set(corpus.papers.map(p => p.url)).size, 76);
  assert.equal(book.topics.length, 15);
  assert.equal(book.branches.length, 6);
  for (const p of corpus.papers) {
    assert.match(p.id, /^[a-z]+[0-9]{4}[a-z]+$/);
    assert.match(p.url, /^https:\/\//);
    assert.ok(p.title && p.year);
    assert.equal(p.topic, undefined);
    assert.equal(p.label, undefined);
    assert.equal(p.behaviors, undefined);
  }
  for (const key of ["petrov2026brokenmath", "baek2026researchers", "liu2025unveiling", "deng2025words"]) {
    assert.ok(corpus.papers.some(p => p.id === key));
  }
  for (const topic of book.topics) assert.ok(book.branches.some(b => b.id === topic.branch));
});

test("known 2x2 contingency example: observed=.7 expected=.5 kappa=.4", () => {
  const r = nominalAgreement(["x","x","x","x","x","y","y","y","y","y"], ["x","x","x","x","y","x","x","y","y","y"]);
  assert.deepEqual(r.matrix, [[4,1],[2,3]]);
  assert.equal(r.n, 10); approx(r.observed, .7); approx(r.expected, .5); approx(r.kappa, .4);
});
test("perfect nonconstant agreement and complete disagreement", () => {
  assert.equal(nominalAgreement(["a","b"],["a","b"]).kappa, 1);
  assert.equal(nominalAgreement(["a","b"],["b","a"]).kappa, -1);
  assert.equal(nominalAgreement(["a","a"],["b","b"]).kappa, 0);
});
test("constant identical labels have 100% agreement and undefined kappa", () => {
  const r = nominalAgreement(["a","a"],["a","a"]);
  assert.equal(r.observed, 1); assert.equal(r.kappa, null); assert.match(r.reason, /Undefined/);
});
test("pairwise missing and unclear exclusion retains explicit not-measured/not-applicable codes", () => {
  const r = nominalAgreement([null,"a","unclear","not-measured","not-applicable"],
    ["a",undefined,"b","not-measured","not-applicable"]);
  assert.equal(r.n, 2); assert.equal(r.missingA, 2); assert.equal(r.missingB, 1);
  assert.equal(r.excluded, 3); assert.equal(r.observed, 1); assert.equal(r.kappa, 1);
  assert.equal(nominalAgreement([],[]).kappa, null);
  assert.equal(nominalAgreement([null],[null]).n, 0);
});
test("multi-category kappa uses marginal counts rather than 1 / category count", () => {
  const r = nominalAgreement(["a","a","a","b","c"], ["a","b","a","b","c"]);
  approx(r.expected, (3*2 + 1*2 + 1*1)/25);
  approx(r.kappa, (.8-.36)/(1-.36));
  assert.throws(() => nominalAgreement(["a"],[]));
});
test("bootstrap is reproducible and handles degeneracy", () => {
  const a = ["a","a","b","b","c","c","a","b"], b = ["a","b","b","b","c","a","a","b"];
  const x = bootstrapKappa(a,b,200,123), y = bootstrapKappa(a,b,200,123);
  assert.deepEqual(x,y); assert.ok(x.low <= x.high); assert.ok(x.valid >= 180);
  assert.equal(bootstrapKappa(["a","a"],["a","a"],200).low, null);
});
test("final exports require full core ratings and a genuine explicit workflow attestation", () => {
  const valid = fixture();
  assert.equal(validateExport(valid,corpus,book,true).ratings.length,76);
  for (const mutate of [
    x => { x.attestation = false; }, x => { x.lockedAt = null; },
    x => { x.ratings[0].status = "draft"; }, x => { x.ratings[0].topic = null; },
    x => { x.ratings[0].evidence = ""; }, x => { x.reviewer.exposure = null; },
    x => { x.reviewer.assistance = " "; },
  ]) {
    const bad = structuredClone(valid); mutate(bad);
    assert.throws(() => validateExport(bad,corpus,book,true));
  }
});
test("imports reject wrong corpora, codebooks, duplicate/unknown records and invalid categories", () => {
  for (const mutate of [
    x => { x.corpusId = "other"; }, x => { x.codebookId = "other"; },
    x => { x.ratings[1].paperId = x.ratings[0].paperId; },
    x => { x.ratings[0].paperId = "unknown"; }, x => { x.paperIds.pop(); },
    x => { x.ratings[0].topic = "made-up"; }, x => { x.ratings[0].cells.D = "yes"; },
    x => { x.ratings[0].behaviors = ["sycophancy","background"]; },
    x => { x.ratings[0].behaviors = ["sycophancy","sycophancy"]; },
    x => { x.reviewer.calibrationIds = ["not-in-corpus"]; },
  ]) {
    const bad = fixture(); mutate(bad); assert.throws(() => validateExport(bad,corpus,book));
  }
});
test("draft backup can include incomplete rows, but cannot masquerade as a finalized file", () => {
  const data = fixture(); data.lockedAt = null; data.attestation = false;
  data.ratings[0] = blankRating(corpus.papers[0].id);
  assert.ok(validateExport(data,corpus,book));
  assert.throws(() => validateExport(data,corpus,book,true));
});
test("two distinct slots, sessions and reviewer identifiers are required", () => {
  const a = fixture(), b = fixture("B");
  assert.equal(validatePair(b,a,corpus,book)[0].reviewer.slot,"A");
  assert.throws(() => validatePair(a,a,corpus,book));
  const sameSession = structuredClone(b); sameSession.sessionId = a.sessionId;
  assert.throws(() => validatePair(a,sameSession,corpus,book));
  const sameName = structuredClone(b); sameName.reviewer.name = a.reviewer.name;
  assert.throws(() => validatePair(a,sameName,corpus,book));
});
test("multilabel order is immaterial; missing optional fields do not become negative judgments", () => {
  const a = fixture().ratings[0], b = structuredClone(a);
  a.behaviors = ["apology","acknowledgement"]; b.behaviors = ["acknowledgement","apology"];
  assert.equal(differences(a,b,book).length,0);
  b.settings = ["text"];
  assert.equal(differences(a,b,book)[0].id,"settings");
});
test("analysis joins paper IDs, excludes unassessed options, and derives branch from subtopic", () => {
  const a = fixture(), b = fixture("B");
  b.ratings.reverse();
  const r = analyze(a,b,corpus,book);
  assert.equal(r.metrics[0].kappa,1); assert.equal(r.metrics[1].kappa,1);
  assert.equal(r.conflicts.length,0);
  assert.equal(r.metrics.find(m => m.id === "eligibility").n,0);
  assert.equal(r.metrics.find(m => m.id === "setting:text").n,0);
  assert.equal(r.metrics.find(m => m.id === "behavior:sycophancy").n,76);
  assert.equal(r.behaviorSets.exactAgreement,1);
  assert.equal(r.behaviorSets.meanJaccard,1);
});
test("calibration sensitivity excludes the union of disclosed papers", () => {
  const a = fixture(), b = fixture("B");
  a.reviewer.calibrationIds = corpus.papers.slice(0,2).map(p => p.id);
  b.reviewer.calibrationIds = corpus.papers.slice(1,3).map(p => p.id);
  a.reviewer.calibrationNote = b.reviewer.calibrationNote = "Synthetic pilot.";
  const r = analyze(a,b,corpus,book);
  assert.equal(r.calibrationIds.length,3); assert.equal(r.metrics[0].n,76); assert.equal(r.sensitivity[0].n,73);
});
test("consensus is separate and original files/statistics remain unchanged", () => {
  const a = fixture(), b = fixture("B");
  b.ratings[0].topic = "visual-background";
  const originals = JSON.stringify([a,b]);
  const before = analyze(a,b,corpus,book);
  assert.equal(before.conflicts.length,1);
  assert.throws(() => consensusExport([a,b],{},corpus,book));
  const id = a.ratings[0].paperId;
  const resolution = {[id]: { rating: structuredClone(b.ratings[0]), note: "Synthetic joint source check.", resolvedAt: stamp }};
  const output = consensusExport([a,b],resolution,corpus,book);
  assert.equal(output.ratings[0].topic,"visual-background");
  assert.equal(JSON.stringify([a,b]), originals);
  assert.deepEqual(analyze(a,b,corpus,book).metrics,before.metrics);
  assert.equal(output.ratings.length,76);
  assert.equal(output.ratings[0].branch,book.topics.find(t => t.id === output.ratings[0].topic).branch);
  assert.equal(Object.values(output.counts.branches).reduce((x,y) => x + y,0),76);
  assert.equal(output.counts.eligibilityUnassessed,76);
  assert.match(reportMarkdown(before,resolution), /1 currently have a recorded consensus/);
  assert.match(reportLatex(before,resolution), /All 1 papers/);
  assert.match(reportLatex(before,resolution), /after the draft taxonomy had been assembled/);
  assert.match(reportLatex(before,resolution), /not human ratings\./);
});
test("LaTeX report handles undefined kappa without emitting NaN and identifier metacharacters safely", () => {
  const a = fixture(), b = fixture("B");
  a.ratings.forEach((r,i) => { r.topic = "visual-background"; b.ratings[i].topic = "visual-background"; });
  b.reviewer.assistance = "a_b & 50% #test";
  const result = analyze(a,b,corpus,book);
  assert.equal(result.metrics[0].kappa,null);
  const text = reportLatex(result);
  assert.match(text, /\\kappa\$ was undefined/);
  assert.doesNotMatch(text, /NaN|undefined\$/);
  assert.match(text, /a\\_b \\& 50\\% \\#test/);
});
test("spreadsheet injection and LaTeX metacharacters are escaped in public exports", () => {
  const output = csv([["=SUM(A1)",'a,"b"\nc',"-expression",-1," @formula"]]);
  assert.ok(output.includes("\"'=SUM(A1)\""));
  assert.ok(output.includes('"a,""b""\nc"'));
  assert.ok(output.includes("\"'-expression\""));
  assert.ok(output.includes('"-1"'));
  assert.ok(output.includes("\"' @formula\""));
  assert.equal(latexEscape("a_b & 50%"),"a\\_b \\& 50\\%");
  assert.match(ratingsCsv(fixture(),corpus), /SYNTHETIC TEST ONLY/);
});
test("invalid completion cannot pass with a background tag plus a direct behavior", () => {
  const row = fixture().ratings[0]; row.behaviors = ["background","apology"];
  assert.throws(() => validateRating(row,book,true));
});
test("the command-line analyzer reproduces files without modifying source exports", () => {
  const directory = mkdtempSync(join(tmpdir(), "review-agreement-test-"));
  try {
    const a = fixture(), b = fixture("B");
    b.ratings[0].topic = "visual-background";
    const fa = join(directory,"a.json"), fb = join(directory,"b.json"), out = join(directory,"out");
    const before = JSON.stringify(a);
    writeFileSync(fa,JSON.stringify(a)); writeFileSync(fb,JSON.stringify(b));
    const script = fileURLToPath(new URL("../scripts/analyze-review.mjs",import.meta.url));
    const run = spawnSync(process.execPath,[script,fa,fb,out],{encoding:"utf8"});
    assert.equal(run.status,0,run.stderr);
    const result = JSON.parse(readFileSync(join(out,"agreement.json"),"utf8"));
    assert.equal(result.conflicts[0].paperId,b.ratings[0].paperId);
    assert.equal(result.metrics[0].agreements,75);
    assert.equal(JSON.stringify(JSON.parse(readFileSync(fa,"utf8"))),before);
    assert.match(readFileSync(join(out,"agreement.tex"),"utf8"),/95\\% paired-paper bootstrap CI/);
    assert.ok(readFileSync(join(out,"contingencies.csv"),"utf8").startsWith("\uFEFF\"dimension\""));
    const rejected = spawnSync(process.execPath,[script,fa,fa],{encoding:"utf8"});
    assert.notEqual(rejected.status,0);
    assert.match(rejected.stderr,/distinct reviewer slots|Reviewer A/);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
