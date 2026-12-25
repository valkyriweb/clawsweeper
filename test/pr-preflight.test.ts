import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatHygienePromptContext, scanPrDiffHygiene } from "../dist/pr-preflight.js";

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

test("formatHygienePromptContext lists findings and stays empty on a clean diff", () => {
  const context = formatHygienePromptContext(scanPrDiffHygiene(SLOPPY_DIFF));
  assert.match(context, /debugger_statement/);
  assert.match(context, /unjustified_lint_suppression/);
  assert.equal(formatHygienePromptContext(scanPrDiffHygiene("")), "");
});

test("the review workflow publishes only the verdict of a review of this head", () => {
  const workflow = readFileSync(".github/workflows/pr-review-check.yml", "utf8");
  const steps = workflow.split(/^ {6}- /m);
  const review = steps.find((step) => step.startsWith("name: Review PR diff\n"));
  const publish = steps.find((step) => step.startsWith("name: Publish agent-review check\n"));
  assert.ok(review && publish);
  for (const step of [review, publish]) {
    assert.match(step, /^ +if: \$\{\{ steps\.pr\.outputs\.skip == 'false' \}\}$/m);
  }
  assert.doesNotMatch(workflow, /--conclusion success/);
});
