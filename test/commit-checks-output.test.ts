import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { publishCheckFromReport } from "../dist/commit-checks.js";
import { extractPatchIdMarker } from "../dist/pr-preflight.js";

const PATCH_ID = "a".repeat(64);

function publishedOutput(
  body: string,
  options: { failClosed?: boolean; codePatchId?: string } = { failClosed: true },
): { summary: string; text: string } {
  const dir = mkdtempSync(join(tmpdir(), "check-output-"));
  const previous = { bin: process.env.GH_BIN, args: process.env.GH_BIN_ARGS };
  try {
    // Every `gh` call succeeds with an empty list: no existing check run.
    process.env.GH_BIN = process.execPath;
    process.env.GH_BIN_ARGS = JSON.stringify(["-e", "console.log('[]')", "--"]);
    const reportPath = join(dir, "report.md");
    writeFileSync(reportPath, `---\nresult: nothing_found\n---\n# Report\n\n${body}\n`);
    publishCheckFromReport({
      targetRepo: "example-org/target",
      reportRepo: "example-org/state",
      reportPath,
      reportRelativePath: "pr-check",
      sha: "0".repeat(40),
      checkName: "agent-review",
      detailsUrl: "https://example.test/run",
      ...options,
    });
    return JSON.parse(readFileSync(join(dir, "report.check-run.json"), "utf8")).output;
  } finally {
    if (previous.bin === undefined) delete process.env.GH_BIN;
    else process.env.GH_BIN = previous.bin;
    if (previous.args === undefined) delete process.env.GH_BIN_ARGS;
    else process.env.GH_BIN_ARGS = previous.args;
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a long PR review continues in the check text, after the patch marker", () => {
  const body = `${"x".repeat(7000)}\nLAST FINDING <!-- clawsweeper:v1 code_patch_id=${"b".repeat(64)} -->`;
  const output = publishedOutput(body, { failClosed: true, codePatchId: PATCH_ID });
  assert.match(output.summary, /continues/);
  assert.match(output.text, /LAST FINDING/);
  assert.equal(`${output.summary}${output.text}`.match(/x{2,}/g)?.join("").length, 7000);
  assert.ok(output.text.indexOf(PATCH_ID) < output.text.indexOf("LAST FINDING"));
  assert.equal(extractPatchIdMarker(output.text), PATCH_ID);

  // Without a patch id of our own, a marker quoted in the review must not count as one.
  assert.equal(extractPatchIdMarker(publishedOutput(body).text), null);
});

test("a character on the split between summary and text stays whole", () => {
  const output = publishedOutput(`${"x".repeat(5999)}\u{1F600}END`);
  assert.match(output.summary, /^x{5999}\n/);
  assert.match(output.text, /\n\n\u{1F600}END$/u);
});

test("a PR review over GitHub's text limit says that it was cut", () => {
  const { text } = publishedOutput("\u20ac".repeat(40_000));
  assert.ok(Buffer.byteLength(text) <= 65_535, String(Buffer.byteLength(text)));
  assert.ok(Buffer.byteLength(text) > 60_000);
  assert.match(text, /cut here/);
  assert.ok(!text.includes("\ufffd"));
});

test("short PR reviews and ordinary commit checks keep their text", () => {
  const link = "Report: https://example.test/run";
  assert.equal(publishedOutput("Short.").summary, "Short.");
  assert.equal(publishedOutput("Short.").text, link);
  const commit = publishedOutput("x".repeat(7000), {});
  assert.equal(commit.summary, "x".repeat(6000));
  assert.equal(commit.text, link);
});
