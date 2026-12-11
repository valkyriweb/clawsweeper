import assert from "node:assert/strict";
import test from "node:test";
import {
  computeCanonicalPatchIds,
  evaluatePrPreflight,
  extractPatchIdMarker,
  formatPatchIdMarker,
  scanPrDiffHygiene,
} from "../dist/pr-preflight.js";

const BASE_DIFF = [
  "diff --git a/src/math.ts b/src/math.ts",
  "index 1111111..2222222 100644",
  "--- a/src/math.ts",
  "+++ b/src/math.ts",
  "@@ -1,3 +1,5 @@",
  " export function add(a: number, b: number): number {",
  "+  // @ts-ignore -- intentional overload bridge",
  "   return a + b;",
  " }",
].join("\n");

const REBASED_PLUS_DOCS_DIFF = [
  "diff --git a/src/math.ts b/src/math.ts",
  "index 8888888..9999999 100644",
  "--- a/src/math.ts",
  "+++ b/src/math.ts",
  "@@ -42,3 +42,5 @@",
  " export function add(a: number, b: number): number {",
  "+  // @ts-ignore -- intentional overload bridge",
  "   return a + b;",
  " }",
  "diff --git a/README.md b/README.md",
  "index 3333333..4444444 100644",
  "--- a/README.md",
  "+++ b/README.md",
  "@@ -1,1 +1,2 @@",
  " # Math",
  "+Documented add helper.",
].join("\n");

const SLOPPY_DIFF = [
  "diff --git a/src/service.ts b/src/service.ts",
  "@@ -1,2 +1,9 @@",
  " export function run(): number {",
  "+  debugger;",
  "+  // @ts-ignore",
  "+  console.log('noisy');",
  "+  try { return 1; } catch (err) {}",
  "+  const ok = '// @ts-ignore';",
  "+  return ok.length;",
  " }",
  "diff --git a/test/service.test.ts b/test/service.test.ts",
  "@@ -1,0 +1,2 @@",
  "++  // @ts-ignore",
  '+const literal = "/* oxlint-disable */";',
].join("\n");

test("computeCanonicalPatchIds stays invariant across clean rebases and docs-only edits", () => {
  const first = computeCanonicalPatchIds(BASE_DIFF);
  const second = computeCanonicalPatchIds(REBASED_PLUS_DOCS_DIFF);
  assert.equal(first.codePatchId, second.codePatchId);
  assert.notEqual(first.patchId, second.patchId);
  assert.deepEqual(second.codeFiles, ["src/math.ts"]);
  assert.deepEqual(second.docsFiles, ["README.md"]);
  assert.equal(second.docsOnly, false);
});

test("formatPatchIdMarker and extractPatchIdMarker round-trip valid sha256 ids", () => {
  const id = computeCanonicalPatchIds(BASE_DIFF).codePatchId;
  const marker = formatPatchIdMarker(id);
  assert.equal(extractPatchIdMarker(`Report: https://example.test\n${marker}`), id);
  assert.equal(extractPatchIdMarker("No marker here"), null);
  assert.throws(() => formatPatchIdMarker("not-a-sha"), /Invalid codePatchId/);
});

test("scanPrDiffHygiene catches real slop while ignoring quoted literals and test diff fixtures", () => {
  const result = scanPrDiffHygiene(SLOPPY_DIFF);
  assert.equal(result.ok, false);
  assert.equal(result.errors, 3);
  assert.equal(result.warnings, 1);
  const codes = result.findings.map((f) => f.code);
  assert.deepEqual(codes, [
    "debugger_statement",
    "unjustified_lint_suppression",
    "stray_console_log",
    "empty_catch",
  ]);
});

test("scanPrDiffHygiene warns on oversized non-test file churn and test bloat ratio", () => {
  const code = Array.from({ length: 25 }, (_, i) => `+export const v${i} = ${i};`).join("\n");
  const tests = Array.from({ length: 90 }, (_, i) => `+assert.equal(${i}, ${i});`).join("\n");
  const diff = [
    "diff --git a/src/big.ts b/src/big.ts",
    "@@ -1,0 +1,25 @@",
    code,
    "diff --git a/test/big.test.ts b/test/big.test.ts",
    "@@ -1,0 +1,90 @@",
    tests,
  ].join("\n");
  const result = scanPrDiffHygiene(diff, 20, 3.0);
  assert.equal(result.ok, true);
  assert.ok(result.findings.some((f) => f.code === "oversized_file_churn"));
  assert.ok(result.findings.some((f) => f.code === "test_bloat_ratio"));
});

test("evaluatePrPreflight carries forward approved reviews on matching codePatchId", () => {
  const priorId = computeCanonicalPatchIds(BASE_DIFF).codePatchId;
  const decision = evaluatePrPreflight(REBASED_PLUS_DOCS_DIFF, [
    {
      sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      status: "completed",
      conclusion: "failure",
      summary: formatPatchIdMarker(priorId),
      text: "",
      detailsUrl: "https://github.com/valkyriweb/clawsweeper/actions/runs/1",
    },
    {
      sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      status: "completed",
      conclusion: "success",
      summary: "Nothing found.",
      text: `Report: https://example.test\n${formatPatchIdMarker(priorId)}`,
      detailsUrl: "https://github.com/valkyriweb/clawsweeper/actions/runs/2",
    },
  ]);
  assert.equal(decision.decision, "carry_forward_approved");
  assert.equal(decision.carriedFromSha, "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  assert.equal(decision.carriedFromUrl, "https://github.com/valkyriweb/clawsweeper/actions/runs/2");
  assert.equal(decision.promptContext, "");
});

test("evaluatePrPreflight requires full review when code changed and includes hygiene context", () => {
  const priorId = computeCanonicalPatchIds(BASE_DIFF).codePatchId;
  const decision = evaluatePrPreflight(SLOPPY_DIFF, [
    {
      sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      status: "completed",
      conclusion: "success",
      summary: "",
      text: formatPatchIdMarker(priorId),
      detailsUrl: "https://github.com/valkyriweb/clawsweeper/actions/runs/2",
    },
  ]);
  assert.equal(decision.decision, "full_review");
  assert.equal(decision.carriedFromSha, null);
  assert.match(decision.promptContext, /debugger_statement/);
  assert.match(decision.promptContext, /unjustified_lint_suppression/);
});
