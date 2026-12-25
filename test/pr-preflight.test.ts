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

const REBASED_DIFF = [
  "diff --git a/src/math.ts b/src/math.ts",
  "index 8888888..9999999 100644",
  "--- a/src/math.ts",
  "+++ b/src/math.ts",
  "@@ -42,3 +42,5 @@",
  " export function add(a: number, b: number): number {",
  "+  // @ts-ignore -- intentional overload bridge",
  "   return a + b;",
  " }",
].join("\n");

const REBASED_PLUS_DOCS_DIFF = [
  REBASED_DIFF,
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

test("computeCanonicalPatchIds changes whenever the diff changes", () => {
  const first = computeCanonicalPatchIds(BASE_DIFF);
  const second = computeCanonicalPatchIds(REBASED_PLUS_DOCS_DIFF);
  assert.equal(first.codePatchId, computeCanonicalPatchIds(BASE_DIFF).codePatchId);
  assert.notEqual(first.codePatchId, computeCanonicalPatchIds(REBASED_DIFF).codePatchId);
  assert.notEqual(first.codePatchId, second.codePatchId);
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
  const decision = evaluatePrPreflight(BASE_DIFF, [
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

function decisionAfterApproval(approvedDiff: string, headDiff: string) {
  return evaluatePrPreflight(headDiff, [
    {
      sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      status: "completed",
      conclusion: "success",
      summary: "",
      text: formatPatchIdMarker(computeCanonicalPatchIds(approvedDiff).codePatchId),
      detailsUrl: "",
    },
  ]).decision;
}

const SCRIPT_DIFF = [
  "diff --git a/run.sh b/run.sh",
  "index 1111111..2222222 100644",
  "--- a/run.sh",
  "+++ b/run.sh",
  "@@ -1,2 +1,3 @@ setup",
  " #!/bin/sh",
  "+echo ready",
  " -- keep",
].join("\n");
const BINARY_DIFF = [
  "diff --git a/tool.wasm b/tool.wasm",
  "index 1111111..2222222 100644",
  "Binary files a/tool.wasm and b/tool.wasm differ",
].join("\n");

for (const [change, approved, head] of [
  [
    "the same line moved to another function",
    SCRIPT_DIFF,
    SCRIPT_DIFF.replace("@@ setup", "@@ cleanup"),
  ],
  [
    "the same line moved to an identical block elsewhere in the file",
    SCRIPT_DIFF,
    SCRIPT_DIFF.replace("@@ -1,2 +1,3 @@", "@@ -41,2 +41,3 @@"),
  ],
  [
    "the file changed outside the visible lines",
    SCRIPT_DIFF,
    SCRIPT_DIFF.replace("2222222", "3333333"),
  ],
  [
    "a package was added to requirements.txt",
    SCRIPT_DIFF,
    `${SCRIPT_DIFF}\ndiff --git a/requirements.txt b/requirements.txt\n@@ -0,0 +1 @@\n+example==1.0`,
  ],
  [
    "a script became executable",
    SCRIPT_DIFF,
    SCRIPT_DIFF.replace(
      "index 1111111..2222222 100644",
      "old mode 100644\nnew mode 100755\nindex 1111111..2222222",
    ),
  ],
  [
    "a line that starts with two dashes was removed",
    SCRIPT_DIFF,
    SCRIPT_DIFF.replace(" -- keep", "--- keep"),
  ],
  ["a line ending changed", SCRIPT_DIFF, SCRIPT_DIFF.replace("ready", "ready\r")],
  ["a binary file changed", BINARY_DIFF, BINARY_DIFF.replace("2222222", "3333333")],
  ["README.md changed", BASE_DIFF, REBASED_PLUS_DOCS_DIFF],
] as const) {
  test(`evaluatePrPreflight requires full review when ${change}`, () => {
    assert.equal(decisionAfterApproval(approved, approved), "carry_forward_approved");
    assert.equal(decisionAfterApproval(approved, head), "full_review");
  });
}

test("evaluatePrPreflight requires full review when the diff is not valid UTF-8", () => {
  const diff = SCRIPT_DIFF.replace("ready", "\uFFFD");
  assert.equal(decisionAfterApproval(diff, diff), "full_review");
});

test("evaluatePrPreflight reads approvals only from the check text", () => {
  const { codePatchId } = computeCanonicalPatchIds(SCRIPT_DIFF);
  const marker = (version: string, id: string) =>
    `<!-- clawsweeper:${version} code_patch_id=${id} -->`;
  const decide = (text: string, summary: string) =>
    evaluatePrPreflight(SCRIPT_DIFF, [
      {
        sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        status: "completed",
        conclusion: "success",
        summary,
        text,
        detailsUrl: "",
      },
    ]).decision;
  assert.equal(decide(formatPatchIdMarker(codePatchId), ""), "carry_forward_approved");
  assert.equal(decide(marker("v1", codePatchId), marker("v2", codePatchId)), "full_review");
  assert.equal(decide("", marker("v2", codePatchId)), "full_review");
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
