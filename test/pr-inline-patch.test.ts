import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildInlinePatch } from "../dist/pr-inline-patch.js";

function git(dir: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "Fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      GIT_CONFIG_NOSYSTEM: "1",
      HOME: dir,
    },
  }).trim();
}

function fixture(headContent: string): { dir: string; base: string; head: string } {
  const dir = mkdtempSync(join(tmpdir(), "inline-patch-"));
  git(dir, "init", "-q");
  writeFileSync(join(dir, "CONTRIBUTING.md"), "# Contributing\n\nOld rule.\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "base");
  const base = git(dir, "rev-parse", "HEAD");
  writeFileSync(join(dir, "CONTRIBUTING.md"), headContent);
  writeFileSync(join(dir, "NEW.md"), "brand new\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "head");
  return { dir, base, head: git(dir, "rev-parse", "HEAD") };
}

test("inline patch includes the full diff and base versions of modified files", () => {
  const { dir, base, head } = fixture("# Contributing\n\nNew rule from the PR.\n");
  try {
    const result = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.markdown, /\+New rule from the PR\./);
    assert.match(result.markdown, /-Old rule\./);
    assert.match(result.markdown, /\+brand new/);
    assert.match(
      result.markdown,
      /### Base file "CONTRIBUTING\.md"\n\n````\n# Contributing\n\nOld rule\./,
    );
    assert.doesNotMatch(result.markdown, /### Base file "NEW\.md"/);
    assert.match(result.markdown, /do not run commands/);
    // Nothing here checks that the target repository has CI or that its tests ran.
    assert.doesNotMatch(result.markdown, /CI runs the tests/);
    assert.match(result.markdown, /Record under Limitations that no tests were run in this review/);
    // review-commit.md says "inconclusive" when checks cannot run, which is every inline review.
    assert.match(result.markdown, /It is not a reason for `result: inconclusive`/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a binary-only change keeps the inconclusive rule, because the patch does not show it", () => {
  const { dir, head: base } = fixture("# Contributing\n");
  try {
    writeFileSync(join(dir, "tool.bin"), Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 1, 2, 3]));
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "binary");
    const head = git(dir, "rev-parse", "HEAD");
    const result = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.markdown, /^Binary files \/dev\/null and b\/tool\.bin differ$/m);
    assert.match(
      result.markdown,
      /Use `result: inconclusive` when the patch has a change you cannot inspect, such as a `Binary files \.\.\. differ` line/,
    );
    assert.match(
      result.markdown,
      /could inspect every change in it, and found no concrete issue, use `result: nothing_found`/,
    );
    // The missing shell on its own is still no reason.
    assert.match(result.markdown, /It is not a reason for `result: inconclusive`/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("inline patch fails closed when the diff exceeds the cap", () => {
  const { dir, base, head } = fixture(`${"x".repeat(5000)}\n`);
  try {
    const result = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head, maxBytes: 1000 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.bytes > 1000);
    assert.match(result.detail, /^PR too large for automatic review/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("renamed files use the base content at their old path, and names stay on one line", () => {
  const dir = mkdtempSync(join(tmpdir(), "inline-patch-"));
  try {
    git(dir, "init", "-q");
    writeFileSync(join(dir, "old.md"), "line one\nline two\nline three\nline four\n");
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "base");
    const base = git(dir, "rev-parse", "HEAD");
    git(dir, "mv", "old.md", "new\n### Injected.md");
    writeFileSync(join(dir, "new\n### Injected.md"), "line one\nline two\nline three\nline 4\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "head");
    const head = git(dir, "rev-parse", "HEAD");
    const result = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.markdown, /### Base file "old\.md"\n\n````\nline one/);
    assert.doesNotMatch(result.markdown, /^### Injected\.md/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the cap counts the final prompt text, wrapper included", () => {
  const { dir, base, head } = fixture("# Contributing\n\nTiny.\n");
  try {
    const result = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head, maxBytes: 300 });
    if (result.ok) assert.ok(Buffer.byteLength(result.markdown, "utf8") <= 300);
    else assert.ok(result.bytes > 300);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("base files that would break the cap are omitted, not fatal", () => {
  const dir = mkdtempSync(join(tmpdir(), "inline-patch-"));
  try {
    git(dir, "init", "-q");
    const lines = Array.from({ length: 200 }, (_, n) => `line ${n}`).join("\n");
    writeFileSync(join(dir, "big.md"), `${lines}\n`);
    git(dir, "add", ".");
    git(dir, "commit", "-qm", "base");
    const base = git(dir, "rev-parse", "HEAD");
    writeFileSync(join(dir, "big.md"), `${lines.replace("line 100", "line one hundred")}\n`);
    git(dir, "commit", "-qam", "head");
    const head = git(dir, "rev-parse", "HEAD");
    const full = buildInlinePatch({ targetDir: dir, baseSha: base, sha: head });
    assert.equal(full.ok, true);
    if (!full.ok) return;
    const result = buildInlinePatch({
      targetDir: dir,
      baseSha: base,
      sha: head,
      maxBytes: full.bytes - 500,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.match(result.markdown, /1 base file\(s\) omitted/);
    assert.ok(result.bytes <= full.bytes - 500);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
