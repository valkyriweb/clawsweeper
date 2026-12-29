import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildInlinePatch } from "../dist/pr-inline-patch.js";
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

test("the fetch step leaves a PR that merged main readable without the token", () => {
  const workflow = readFileSync(".github/workflows/pr-review-check.yml", "utf8");
  const script = workflow
    .split(/^ {6}- /m)
    .find((step) => step.startsWith("name: Fetch base checkout and PR objects\n"))
    ?.split(/^ {8}run: \|\n/m)[1]
    ?.replace(/^ {10}/gm, "");
  assert.ok(script);
  const dir = mkdtempSync(join(tmpdir(), "pr-fetch-"));
  try {
    const source = join(dir, "source");
    const git = (cwd: string, ...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@example.test", "-C", cwd, ...args],
        { encoding: "utf8" },
      ).trim();
    const commit = (message: string) => {
      git(source, "add", "-A");
      git(source, "commit", "-q", "--no-verify", "-m", message);
    };
    const shared = (first: string, last: string) =>
      writeFileSync(join(source, "shared.txt"), `${first}\n${"same\n".repeat(20)}${last}\n`);

    execFileSync("git", ["init", "-q", "-b", "main", source]);
    git(source, "config", "uploadpack.allowFilter", "true");
    git(source, "config", "uploadpack.allowAnySHA1InWant", "true");
    shared("first", "last");
    writeFileSync(join(source, "old-name.txt"), "moved by the PR\n");
    commit("base");
    git(source, "checkout", "-q", "-b", "pr");
    shared("first from the PR", "last");
    git(source, "mv", "old-name.txt", "new-name.txt");
    commit("PR change");
    git(source, "checkout", "-q", "main");
    shared("first", "last from main");
    commit("main change");
    const mergeBase = git(source, "rev-parse", "HEAD");
    git(source, "checkout", "-q", "pr");
    git(source, "merge", "-q", "--no-verify", "--no-edit", "main");
    const head = git(source, "rev-parse", "HEAD");
    git(source, "update-ref", "refs/pull/7/head", head);
    // main moves on, so its checkout no longer brings the base versions along.
    git(source, "checkout", "-q", "main");
    shared("first", "last, changed again");
    writeFileSync(join(source, "old-name.txt"), "changed on main later\n");
    commit("later main change");

    const fetched = spawnSync("bash", ["-c", script], {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        TARGET_TOKEN: "token",
        TARGET_REPO: "owner/repo",
        TARGET_NAME: "target",
        PR_NUMBER: "7",
        HEAD_SHA: head,
        BASE_REF: "main",
        GITHUB_OUTPUT: join(dir, "output"),
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: `url.file://${source}.insteadOf`,
        GIT_CONFIG_VALUE_0: "https://x-access-token:token@github.com/owner/repo.git",
      },
    });
    assert.equal(fetched.status, 0, fetched.stderr);
    assert.equal(readFileSync(join(dir, "output"), "utf8"), `merge_base=${mergeBase}\n`);

    // Without its remote the clone cannot fetch anything it is still missing.
    const target = join(dir, "target");
    git(target, "remote", "set-url", "origin", join(dir, "gone"));
    const result = buildInlinePatch({ targetDir: target, baseSha: mergeBase, sha: head });
    assert.ok(result.ok);
    assert.match(result.markdown, /^\+first from the PR$/m);
    assert.match(result.markdown, /### Base file "shared\.txt"\n\n`+\nfirst\n/);
    assert.match(result.markdown, /### Base file "old-name\.txt"\n\n`+\nmoved by the PR\n/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("preflight keeps the target's source out of its public log", () => {
  const dir = mkdtempSync(join(tmpdir(), "preflight-log-"));
  try {
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@example.test", "-C", dir, ...args],
        { encoding: "utf8" },
      ).trim();
    git("init", "-q");
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", "base");
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(dir, "private-name.ts"), 'console.log("private source");\n');
    git("add", "private-name.ts");
    git("commit", "-q", "--no-verify", "-m", "head");
    const promptOut = join(dir, "notes.md");
    const log = execFileSync(
      process.execPath,
      [
        "dist/commit-sweeper.js",
        "preflight",
        "--target-dir",
        dir,
        "--base-sha",
        base,
        "--head-sha",
        git("rev-parse", "HEAD"),
        "--prompt-out",
        promptOut,
      ],
      { encoding: "utf8" },
    );
    assert.equal(log, "Hygiene findings: 1\n");
    assert.match(readFileSync(promptOut, "utf8"), /private-name\.ts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("preflight keeps the target's source out of its public log when the diff is too large", () => {
  const dir = mkdtempSync(join(tmpdir(), "preflight-overflow-"));
  try {
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=t", "-c", "user.email=t@example.test", "-C", dir, ...args],
        { encoding: "utf8" },
      ).trim();
    git("init", "-q");
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", "base");
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(dir, "private-name.ts"), "secret-target-line\n".repeat(1_000_000));
    git("add", "private-name.ts");
    git("commit", "-q", "--no-verify", "-m", "head");
    const result = spawnSync(
      process.execPath,
      [
        "dist/commit-sweeper.js",
        "preflight",
        "--target-dir",
        dir,
        "--base-sha",
        base,
        "--head-sha",
        git("rev-parse", "HEAD"),
      ],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Could not read the PR diff \(ENOBUFS\)/);
    assert.doesNotMatch(result.stdout + result.stderr, /secret-target-line|private-name/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
