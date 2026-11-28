// Score ccm runs against labels.
// usage: node scripts/score.mjs <results-dir> <papers.yaml> <labels-dir> > results.md
// <results-dir>/ccm-<id>/coverage.json   ccm output (missing → run failed)
// <results-dir>/author/<id>.yaml         the paper repo's formalization.yaml (optional)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";

const [resultsDir, papersFile, labelsDir] = process.argv.slice(2);
const papers = YAML.parse(readFileSync(papersFile, "utf8"));
const KIND = { theorem: "Theorem", lemma: "Lemma", proposition: "Proposition", corollary: "Corollary" };
const ABBR = { thm: "theorem", theorem: "theorem", lem: "lemma", lemma: "lemma", prop: "proposition", proposition: "proposition", cor: "corollary", corollary: "corollary" };
const display = (c) => `${KIND[c.kind]} ${c.number}`;
// "Theorem 1.2", "Theorem 1.2: ...", and "Paper title (Theorem 1.2, equation (8))"
const parseRef = (s) => {
  for (const m of String(s).matchAll(/(?:^|[\s(\[,;])([A-Za-z]+)\.?\s*~?([0-9]+(?:\.[0-9]+)*[a-z]?)(?=$|[\s:,;().—–-])/g)) {
    const k = ABBR[m[1].toLowerCase()];
    if (k) return `${KIND[k]} ${m[2]}`;
  }
  return null;
};
const FORMALIZED = new Set(["verified", "weakened", "assumed"]);
const NOT_VERIFIED_STRICT = new Set(["missing", "corollary_only"]);

const rows = [], failed = [], details = [];
const tot = { mainGaps: 0, gapStrict: 0, gapLenient: 0, autoVerified: 0, falseVerified: 0, declared: 0, declaredFound: 0, results: 0, needsReview: 0 };

for (const p of papers) {
  const covPath = [join(resultsDir, `ccm-${p.id}`, "out", "coverage.json"), join(resultsDir, `ccm-${p.id}`, "coverage.json")].find(existsSync) ?? "";
  if (!existsSync(covPath)) { failed.push(p.id); continue; }
  const cov = JSON.parse(readFileSync(covPath, "utf8"));
  // labels: human file first, then author formalization.yaml
  const human = existsSync(join(labelsDir, `${p.id}.yaml`)) ? YAML.parse(readFileSync(join(labelsDir, `${p.id}.yaml`), "utf8")) : null;
  const authorPath = join(resultsDir, "author", `${p.id}.yaml`);
  const author = existsSync(authorPath) ? YAML.parse(readFileSync(authorPath, "utf8")) : null;
  const declared = new Set((author?.alignment?.statements ?? []).map((s) => parseRef(s.source)).filter(Boolean));
  const label = (c) => {
    const h = human?.labels?.[display(c)];
    if (h) return { value: h, src: "human" };
    if (author) return { value: declared.has(display(c)) ? "formalized" : "not_declared", src: "author" };
    return null;
  };
  const s = { id: p.id, n: cov.claims.length, ver: 0, weak: 0, cor: 0, ass: 0, miss: 0, nr: 0, mainGaps: 0, caught: 0, fv: 0, labelSrc: human ? "human" : author ? "author" : "—" };
  for (const c of cov.claims) {
    tot.results++;
    if (c.status === "needs_review") tot.needsReview++;
    s[{ verified: "ver", weakened: "weak", corollary_only: "cor", assumed: "ass", missing: "miss", needs_review: "nr" }[c.status]]++;
    const l = label(c);
    if (!l) continue;
    const isGap = l.value === "not_declared" || l.value === "missing" || l.value === "corollary_only";
    if (c.is_main && isGap) {
      tot.mainGaps++; s.mainGaps++;
      if (NOT_VERIFIED_STRICT.has(c.status)) { tot.gapStrict++; s.caught++; }
      if (c.status !== "verified" && c.status !== "weakened") tot.gapLenient++;
      details.push(`| ${p.id} | ${display(c)} | ${l.value} (${l.src}) | ${c.status} |`);
    }
    if (c.status === "verified" && c.decided_by === "auto") {
      tot.autoVerified++;
      const wrong = l.src === "human" ? l.value !== "verified" : l.value !== "formalized";
      if (wrong) { tot.falseVerified++; s.fv++; details.push(`| ${p.id} | ${display(c)} | ${l.value} (${l.src}) | **verified (false?)** |`); }
    }
    if (l.value === "formalized" || l.value === "verified" || l.value === "weakened") {
      tot.declared++;
      if (FORMALIZED.has(c.status)) tot.declaredFound++;
    }
  }
  rows.push(s);
}

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}% (${a}/${b})` : "n/a");
const out = [];
out.push("# ccm evaluation", "");
out.push(`Blind mode (author declarations ignored by ccm). Labels: \`labels/\` (human) > authors' \`formalization.yaml\`.`, "");
out.push("| Metric | Value | PRD target |", "|---|---|---|");
out.push(`| Main-result gaps caught as missing/corollary only | ${pct(tot.gapStrict, tot.mainGaps)} | ≥ 90% |`);
out.push(`| Main-result gaps not reported as verified/weakened | ${pct(tot.gapLenient, tot.mainGaps)} | — |`);
out.push(`| Automatic "verified" not backed by the label | ${pct(tot.falseVerified, tot.autoVerified)} | ≤ 2% |`);
out.push(`| Declared-formalized results that ccm found | ${pct(tot.declaredFound, tot.declared)} | — |`);
out.push(`| Results left for human review | ${pct(tot.needsReview, tot.results)} | — |`, "");
out.push("| Paper | Results | verified | weakened | cor. only | assumed | missing | needs review | main gaps caught | false verified? | labels |", "|---|---|---|---|---|---|---|---|---|---|---|");
for (const s of rows) out.push(`| ${s.id} | ${s.n} | ${s.ver} | ${s.weak} | ${s.cor} | ${s.ass} | ${s.miss} | ${s.nr} | ${s.mainGaps ? `${s.caught}/${s.mainGaps}` : "—"} | ${s.fv} | ${s.labelSrc} |`);
if (failed.length) out.push("", `**Runs without output (build or extraction failed):** ${failed.join(", ")}`);
if (details.length) out.push("", "<details><summary>Scored main gaps and suspicious verified</summary>", "", "| Paper | Result | Label | ccm |", "|---|---|---|---|", ...details, "", "</details>");
out.push("", "_Author-derived labels are a proxy: \"not_declared\" means the authors' formalization.yaml does not list the result._");
console.log(out.join("\n"));
