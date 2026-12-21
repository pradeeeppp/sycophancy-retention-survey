// Reproduce the app's statistics without a browser. Node 22+, no packages.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { analyze, agreementCsv, matricesCsv, reportMarkdown, reportLatex } from "../docs/core.mjs";

const [fileA, fileB, outputDirectory] = process.argv.slice(2);
if (!fileA || !fileB) {
  console.error("Usage: node scripts/analyze-review.mjs reviewer-A-FINAL.json reviewer-B-FINAL.json [output-directory]");
  process.exit(1);
}
try {
  const [a,b,corpus,book] = await Promise.all([
    fileA, fileB, new URL("../docs/data/corpus.json", import.meta.url), new URL("../docs/data/codebook.json", import.meta.url),
  ].map(async path => JSON.parse(await readFile(path,"utf8"))));
  const result = analyze(a,b,corpus,book);
  if (!outputDirectory) console.log(reportMarkdown(result));
  else {
    const directory = resolve(outputDirectory);
    await mkdir(directory,{recursive:true});
    await Promise.all([
      ["agreement.json",JSON.stringify(result,null,2)+"\n"],
      ["agreement.md",reportMarkdown(result)],
      ["agreement.tex",reportLatex(result)],
      ["agreement.csv",agreementCsv(result)],
      ["contingencies.csv",matricesCsv(result)],
    ].map(([name,contents]) => writeFile(resolve(directory,name),contents,"utf8")));
    console.log(`Reproduced pre-reconciliation agreement for ${result.n} paired studies in ${directory}`);
  }
} catch (error) {
  console.error(`Analysis stopped: ${error.message}`);
  process.exit(1);
}
