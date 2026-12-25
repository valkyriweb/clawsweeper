#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  changedFilesForCommit,
  isReviewableCommitPath,
  skippedNonCodeReport,
} from "./commit-classifier.js";
import { publishCheckFromReport, splitFrontMatter, upsertCheckRun } from "./commit-checks.js";
import { argBool, argNumber, argString, parseArgs, type Args } from "./clawsweeper-args.js";
import { safeOutputTail } from "./clawsweeper-text.js";
import {
  COMMIT_REVIEW_PROVIDERS,
  isCommitReviewProvider,
  runCommitReviewClaudeCode,
  runCommitReviewCodex,
  runCommitReviewPi,
  type CommitReviewProvider,
  type CommitReviewRunResult,
} from "./commit-review-providers.js";
import { runText } from "./command.js";
import { buildInlinePatch, DEFAULT_INLINE_PATCH_MAX_BYTES } from "./pr-inline-patch.js";
import { evaluatePrPreflight, formatPatchIdMarker, type PriorCheckRun } from "./pr-preflight.js";
import { filterUpstreamSyncMerges, gitRunnerFor } from "./commit-review-selection.js";
import { ghRetryKind, ghRetryWaitMs } from "./github-retry.js";
import { repositoryProfileFor, requireTargetRepo } from "./repository-profiles.js";

export { isReviewableCommitPath } from "./commit-classifier.js";

interface CommitMetadata {
  sha: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  committerName: string;
  committerEmail: string;
  authoredAt: string;
  committedAt: string;
  subject: string;
  coAuthors: string[];
  githubAuthor: string;
  githubCommitter: string;
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_CODEX_MODEL = "gpt-6-luna";
const DEFAULT_REASONING_EFFORT = "high";
const DEFAULT_SERVICE_TIER = "";
const COMMIT_REVIEW_CHECK_NAME = "ClawSweeper Commit Review";

function run(command: string, commandArgs: string[], options: { cwd?: string } = {}): string {
  return runText(command, commandArgs, { cwd: options.cwd });
}

function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true });
}

function assertSha(value: string, label = "sha"): string {
  const sha = value.trim();
  if (!/^[0-9a-f]{40}$/i.test(sha)) throw new Error(`Invalid ${label}: ${value}`);
  return sha.toLowerCase();
}

function repoSlug(targetRepo: string): string {
  return repositoryProfileFor(targetRepo).slug;
}

export function commitReportRelativePath(targetRepo: string, sha: string): string {
  return `records/${repoSlug(targetRepo)}/commits/${assertSha(sha)}.md`;
}

function artifactReportRelativePath(targetRepo: string, sha: string): string {
  return join(repoSlug(targetRepo), "commits", `${assertSha(sha)}.md`);
}

function stripEmailIdentity(value: string): string {
  return value
    .replace(/\s*<[^>\n]*@[^>\n]*>\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function personLabel(name: string, githubLogin: string): string {
  const login = githubLogin.trim();
  if (login && login !== "unknown") return `@${login}`;
  return stripEmailIdentity(name) || "unknown";
}

export function parseCoAuthors(body: string): string[] {
  const coAuthors: string[] = [];
  for (const match of body.matchAll(/^Co-authored-by:\s*(.+?)\s*$/gim)) {
    const value = stripEmailIdentity(match[1]?.trim() ?? "");
    if (value && !coAuthors.includes(value)) coAuthors.push(value);
  }
  return coAuthors;
}

function optionalGhJson(path: string, jq: string): string {
  try {
    return runText("gh", ["api", path, "--jq", jq], {
      maxBuffer: 1024 * 1024,
      trim: "both",
    });
  } catch {
    return "";
  }
}

function commitMetadata(targetDir: string, targetRepo: string, sha: string): CommitMetadata {
  const separator = "\x1f";
  const raw = run(
    "git",
    [
      "show",
      "-s",
      `--format=%H${separator}%P${separator}%an${separator}%ae${separator}%cn${separator}%ce${separator}%aI${separator}%cI${separator}%s${separator}%B`,
      sha,
    ],
    { cwd: targetDir },
  );
  const parts = raw.split(separator);
  const body = parts.slice(9).join(separator);
  const githubAuthor = optionalGhJson(
    `repos/${targetRepo}/commits/${sha}`,
    ".author.login // empty",
  );
  const githubCommitter = optionalGhJson(
    `repos/${targetRepo}/commits/${sha}`,
    ".committer.login // empty",
  );
  return {
    sha: assertSha(parts[0] ?? sha),
    parents: (parts[1] ?? "")
      .split(/\s+/)
      .map((parent) => parent.trim())
      .filter(Boolean),
    authorName: parts[2] ?? "",
    authorEmail: parts[3] ?? "",
    committerName: parts[4] ?? "",
    committerEmail: parts[5] ?? "",
    authoredAt: parts[6] ?? "",
    committedAt: parts[7] ?? "",
    subject: parts[8] ?? "",
    coAuthors: parseCoAuthors(body),
    githubAuthor,
    githubCommitter,
  };
}

function yamlScalar(value: string): string {
  return JSON.stringify(value);
}

function yamlArray(values: string[]): string {
  if (!values.length) return "[]";
  return values.map((value) => `\n  - ${yamlScalar(value)}`).join("");
}

function commitDiffSummary(targetDir: string, baseSha: string, sha: string): string {
  const stat = run("git", ["diff", "--stat", "--summary", `${baseSha}..${sha}`], {
    cwd: targetDir,
  });
  const names = run("git", ["diff", "--name-status", `${baseSha}..${sha}`], { cwd: targetDir });
  return `## Diff Summary

\`\`\`
${stat || "(no stat output)"}
\`\`\`

## Changed Files

\`\`\`
${names || "(no changed files)"}
\`\`\``;
}

function promptForCommit(options: {
  targetDir: string;
  targetRepo: string;
  sha: string;
  baseSha: string;
  metadata: CommitMetadata;
  additionalPrompt: string;
  inlinePatch?: string;
}): string {
  const prompt = readFileSync(join(ROOT, "prompts", "review-commit.md"), "utf8");
  const coAuthors = options.metadata.coAuthors.length
    ? options.metadata.coAuthors.map((value) => `- ${value}`).join("\n")
    : "- none";
  const additionalPrompt = options.additionalPrompt.trim()
    ? `\n## Additional Manual Prompt\n\n${options.additionalPrompt.trim()}\n`
    : "";
  return `${prompt}

## Commit Under Review

- Target repo: ${options.targetRepo}
- Commit SHA: ${options.sha}
- Base SHA: ${options.baseSha}
- Range: ${options.baseSha}..${options.sha}
- Subject: ${options.metadata.subject}
- Author: ${personLabel(options.metadata.authorName, options.metadata.githubAuthor)}
- Committer: ${personLabel(options.metadata.committerName, options.metadata.githubCommitter)}
- GitHub author: ${options.metadata.githubAuthor || "unknown"}
- GitHub committer: ${options.metadata.githubCommitter || "unknown"}
- Authored at: ${options.metadata.authoredAt}
- Committed at: ${options.metadata.committedAt}
- Co-authors:
${coAuthors}

${commitDiffSummary(options.targetDir, options.baseSha, options.sha)}
${options.inlinePatch ? `\n${options.inlinePatch}\n` : ""}${additionalPrompt}`;
}

function stripMarkdownFence(markdown: string): string {
  const trimmed = markdown.trim();
  const match = trimmed.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i);
  return match ? (match[1]?.trim() ?? trimmed) : trimmed;
}

function failureReport(options: {
  targetRepo: string;
  sha: string;
  baseSha: string;
  metadata: CommitMetadata;
  detail: string;
  timeout: boolean;
}): string {
  return `---
sha: ${options.sha}
parent: ${options.baseSha}
repository: ${options.targetRepo}
author: ${yamlScalar(personLabel(options.metadata.authorName, options.metadata.githubAuthor))}
committer: ${yamlScalar(personLabel(options.metadata.committerName, options.metadata.githubCommitter))}
github_author: ${yamlScalar(options.metadata.githubAuthor || "unknown")}
github_committer: ${yamlScalar(options.metadata.githubCommitter || "unknown")}
co_authors: ${options.metadata.coAuthors.length ? yamlArray(options.metadata.coAuthors) : "[]"}
commit_authored_at: ${yamlScalar(options.metadata.authoredAt)}
commit_committed_at: ${yamlScalar(options.metadata.committedAt)}
result: failed
confidence: low
highest_severity: none
check_conclusion: ${options.timeout ? "timed_out" : "neutral"}
reviewed_at: ${new Date().toISOString()}
---

# Commit ${options.sha.slice(0, 12)}

Commit review failed before a reliable report could be produced.

## Failure

\`\`\`
${options.detail}
\`\`\`
`;
}

function ensureCommitReportTimestamps(markdown: string, metadata: CommitMetadata): string {
  const match = markdown.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return markdown;
  const fields = [
    ["commit_authored_at", yamlScalar(metadata.authoredAt)],
    ["commit_committed_at", yamlScalar(metadata.committedAt)],
  ] as const;
  let frontMatter = match[1] ?? "";
  for (const [key, value] of fields) {
    const line = `${key}: ${value}`;
    const pattern = new RegExp(`^${key}:.*$`, "m");
    frontMatter = pattern.test(frontMatter)
      ? frontMatter.replace(pattern, line)
      : frontMatter.replace(/^result:/m, `${line}\nresult:`);
  }
  return markdown.replace(/^---\n[\s\S]*?\n---/, `---\n${frontMatter}\n---`);
}

// Idempotently stamp the resolved provider/model into a commit report's front
// matter (D5 provenance). splitFrontMatter tolerates the extra keys.
function stampReviewProvenance(markdown: string, provider: string, model: string): string {
  const match = markdown.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return markdown;
  const fields: Array<[string, string]> = [["review_provider", yamlScalar(provider)]];
  if (model) fields.push(["review_model", yamlScalar(model)]);
  let frontMatter = match[1] ?? "";
  for (const [key, value] of fields) {
    const line = `${key}: ${value}`;
    const pattern = new RegExp(`^${key}:.*$`, "m");
    frontMatter = pattern.test(frontMatter)
      ? frontMatter.replace(pattern, line)
      : `${frontMatter}\n${line}`;
  }
  return markdown.replace(/^---\n[\s\S]*?\n---/, `---\n${frontMatter}\n---`);
}

// Fail-closed guard for the non-codex providers: a usable report must carry
// front matter with a `sha`. A free-form model that ignored the template gets
// downgraded to a failure report rather than published as-is.
function reportHasFrontMatter(markdown: string): boolean {
  const { frontMatter } = splitFrontMatter(markdown);
  return typeof frontMatter.sha === "string" && frontMatter.sha.trim().length > 0;
}

function reviewCommand(args: Args): void {
  const targetRepo = requireTargetRepo(argString(args, "target_repo", ""));
  const targetDir = resolve(
    argString(args, "target_dir", repositoryProfileFor(targetRepo).checkoutDir),
  );
  const sha = assertSha(argString(args, "commit_sha", ""));
  const metadata = commitMetadata(targetDir, targetRepo, sha);
  const baseSha = assertSha(argString(args, "base_sha", metadata.parents[0] ?? ""), "base sha");
  const reportDir = resolve(argString(args, "report_dir", "records"));
  const artifactMode = argBool(args, "artifact_mode");
  const outputPath = artifactMode
    ? join(reportDir, artifactReportRelativePath(targetRepo, sha))
    : resolve(commitReportRelativePath(targetRepo, sha));
  const additionalPrompt = argString(
    args,
    "additional_prompt",
    process.env.COMMIT_SWEEPER_ADDITIONAL_PROMPT ?? "",
  );

  const providerArg = argString(args, "provider", "codex");
  if (!isCommitReviewProvider(providerArg)) {
    throw new Error(
      `Invalid commit-review provider: ${providerArg} (expected ${COMMIT_REVIEW_PROVIDERS.join(", ")})`,
    );
  }
  const provider: CommitReviewProvider = providerArg;

  // Generic flags with `codex_*` back-compat aliases so the existing
  // commit-review workflow invocation keeps producing a byte-identical codex
  // spawn until PR-3 wires provider branching.
  const explicitModel = argString(args, "model", "") || argString(args, "codex_model", "");
  const model = explicitModel || (provider === "codex" ? DEFAULT_CODEX_MODEL : "");
  const sandboxMode =
    argString(args, "sandbox", "") || argString(args, "codex_sandbox", "danger-full-access");
  const timeoutMs = argNumber(args, "timeout_ms", argNumber(args, "codex_timeout_ms", 1_800_000));
  const workDir = resolve(argString(args, "work_dir", join(reportDir, ".codex")));

  let inlinePatch: string | undefined;
  if (argBool(args, "inline_patch")) {
    const built = buildInlinePatch({
      targetDir,
      baseSha,
      sha,
      maxBytes: argNumber(args, "inline_patch_max_bytes", DEFAULT_INLINE_PATCH_MAX_BYTES),
    });
    if (!built.ok) {
      const markdown = stampReviewProvenance(
        failureReport({ targetRepo, sha, baseSha, metadata, detail: built.detail, timeout: false }),
        provider,
        model,
      );
      ensureDir(dirname(outputPath));
      writeFileSync(outputPath, markdown, "utf8");
      console.error(built.detail);
      console.log(outputPath);
      return;
    }
    inlinePatch = built.markdown;
  }

  const prompt = promptForCommit({
    targetDir,
    targetRepo,
    sha,
    baseSha,
    metadata,
    additionalPrompt,
    ...(inlinePatch ? { inlinePatch } : {}),
  });
  const transport = {
    prompt,
    cwd: targetDir,
    targetRepo,
    sha,
    model,
    sandboxMode,
    timeoutMs,
    workDir,
  };

  let result: CommitReviewRunResult;
  if (provider === "pi") {
    result = runCommitReviewPi(transport);
  } else if (provider === "claude-code") {
    result = runCommitReviewClaudeCode(transport);
  } else {
    result = runCommitReviewCodex({
      ...transport,
      reasoningEffort: argString(args, "codex_reasoning_effort", DEFAULT_REASONING_EFFORT),
      serviceTier: argString(args, "codex_service_tier", DEFAULT_SERVICE_TIER),
    });
  }

  let markdown: string;
  if (!result.ok) {
    markdown = failureReport({
      targetRepo,
      sha,
      baseSha,
      metadata,
      detail: `[${provider}] ${result.detail}`,
      timeout: result.timeout,
    });
  } else {
    const stripped = stripMarkdownFence(result.markdown);
    markdown = reportHasFrontMatter(stripped)
      ? stripped
      : failureReport({
          targetRepo,
          sha,
          baseSha,
          metadata,
          detail: `[${provider}] report was missing valid front matter:\n${safeOutputTail(stripped)}`,
          timeout: false,
        });
  }
  markdown = stampReviewProvenance(markdown, provider, model);
  markdown = ensureCommitReportTimestamps(markdown, metadata);
  ensureDir(dirname(outputPath));
  writeFileSync(outputPath, markdown.endsWith("\n") ? markdown : `${markdown}\n`, "utf8");
  console.log(outputPath);
}

function commitShasArg(value: string): string[] {
  return value
    .split(/[\s,]+/)
    .map((sha) => sha.trim())
    .filter(Boolean)
    .map((sha) => assertSha(sha));
}

function classifyCommand(args: Args): void {
  const targetRepo = requireTargetRepo(argString(args, "target_repo", ""));
  const targetDir = resolve(
    argString(args, "target_dir", repositoryProfileFor(targetRepo).checkoutDir),
  );
  const artifactDir = resolve(argString(args, "artifact_dir", "skipped-commit-artifacts"));
  const commits = commitShasArg(argString(args, "commit_shas", ""));
  const review: string[] = [];
  const skipped: string[] = [];
  for (const sha of commits) {
    const metadata = commitMetadata(targetDir, targetRepo, sha);
    const changedFiles = changedFilesForCommit(targetDir, sha, metadata.parents);
    if (changedFiles.some(isReviewableCommitPath)) {
      review.push(sha);
      continue;
    }
    const outputPath = join(artifactDir, artifactReportRelativePath(targetRepo, sha));
    ensureDir(dirname(outputPath));
    writeFileSync(
      outputPath,
      skippedNonCodeReport({ targetRepo, sha, metadata, changedFiles }),
      "utf8",
    );
    skipped.push(sha);
  }
  console.log(JSON.stringify({ review, skipped }, null, 2));
}

// Workflow selection step: drop upstream-sync merges (and the upstream commits
// they bring in) for targets that set `commit_review_skip_merge_subject_pattern`.
// Prints the kept SHAs one per line; other targets pass through unchanged.
function filterSyncMergesCommand(args: Args): void {
  const targetRepo = requireTargetRepo(argString(args, "target_repo", ""));
  const profile = repositoryProfileFor(targetRepo);
  const targetDir = resolve(argString(args, "target_dir", profile.checkoutDir));
  const commits = commitShasArg(argString(args, "commit_shas", ""));
  const result = filterUpstreamSyncMerges(
    commits,
    profile.commitReviewSkipMergeSubjectPattern,
    gitRunnerFor(targetDir),
  );
  if (result.skippedMerges.length > 0) {
    console.error(
      `Skipped ${result.skippedMerges.length} upstream-sync merge(s) and ${result.skippedUpstreamCommits.length} upstream commit(s) for ${targetRepo}: ${result.skippedMerges.join(", ")}`,
    );
  }
  if (result.commits.length > 0) console.log(result.commits.join("\n"));
}

function publishCheckCommand(args: Args): void {
  const targetRepo = requireTargetRepo(argString(args, "target_repo", ""));
  const reportRepo = argString(
    args,
    "report_repo",
    process.env.GITHUB_REPOSITORY ?? "openclaw/clawsweeper",
  );
  const reportBaseUrl = argString(args, "report_base_url", "");
  const reportPath = argString(args, "report_path", "");
  if (!reportPath) throw new Error("Missing --report-path");
  const markdown = readFileSync(reportPath, "utf8");
  const { frontMatter } = splitFrontMatter(markdown);
  const sha = assertSha(argString(args, "commit_sha", frontMatter.sha ?? ""));
  const reportRelativePath =
    argString(args, "report_relative_path", "") || commitReportRelativePath(targetRepo, sha);
  publishCheckFromReport({
    targetRepo,
    reportRepo,
    reportBaseUrl,
    reportPath,
    reportRelativePath,
    sha,
    checkName: argString(args, "check_name", COMMIT_REVIEW_CHECK_NAME),
    failClosed: argBool(args, "fail_closed"),
    rerunHint: argString(args, "rerun_hint", ""),
    ...(argString(args, "details_url", "")
      ? { detailsUrl: argString(args, "details_url", "") }
      : {}),
    ...(argString(args, "code_patch_id", "")
      ? { codePatchId: argString(args, "code_patch_id", "") }
      : {}),
  });
}

const CHECK_CONCLUSIONS = new Set(["success", "failure", "neutral", "timed_out", "cancelled"]);

// Sets a check run without a review report: `in_progress` when a PR review
// starts, `failure` when it errors, `cancelled` when a newer push supersedes it.
function setCheckCommand(args: Args): void {
  const targetRepo = requireTargetRepo(argString(args, "target_repo", ""));
  const sha = assertSha(argString(args, "commit_sha", ""));
  const status = argString(args, "status", "completed");
  if (status !== "in_progress" && status !== "completed") {
    throw new Error(`Invalid check status: ${status}`);
  }
  const conclusion = argString(args, "conclusion", "failure");
  if (status === "completed" && !CHECK_CONCLUSIONS.has(conclusion)) {
    throw new Error(`Invalid check conclusion: ${conclusion}`);
  }
  const workDir = resolve(argString(args, "work_dir", "."));
  ensureDir(workDir);
  const codePatchId = argString(args, "code_patch_id", "");
  const explicitText = argString(args, "text", "");
  const textParts = [
    ...(explicitText ? [explicitText] : []),
    ...(codePatchId ? [formatPatchIdMarker(codePatchId)] : []),
  ];
  const combinedText = textParts.join("\n");
  upsertCheckRun({
    targetRepo,
    sha,
    checkName: argString(args, "check_name", COMMIT_REVIEW_CHECK_NAME),
    status,
    ...(status === "completed"
      ? { conclusion: conclusion as "success" | "failure" | "neutral" | "timed_out" | "cancelled" }
      : {}),
    title: argString(args, "title", status === "in_progress" ? "Review running" : "Review failed"),
    summary: argString(args, "summary", ""),
    ...(combinedText ? { text: combinedText } : {}),
    ...(argString(args, "details_url", "")
      ? { detailsUrl: argString(args, "details_url", "") }
      : {}),
    payloadPath: join(workDir, `${sha}.set-check.json`),
  });
}

function collectPriorPrShas(targetRepo: string, prNumber: string, headSha: string): string[] {
  const seen = new Set<string>([headSha]);
  const prior: string[] = [];
  const pushSha = (candidate: string): void => {
    const sha = candidate.trim().toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(sha) || seen.has(sha)) return;
    seen.add(sha);
    prior.push(sha);
  };
  try {
    const timelineRaw = runText(
      "gh",
      [
        "api",
        `repos/${targetRepo}/issues/${prNumber}/timeline?per_page=100`,
        "--jq",
        '[.[] | select(.event == "head_ref_force_pushed") | .before // empty] | reverse | .[]',
      ],
      { maxBuffer: 1024 * 1024, trim: "both" },
    );
    for (const line of timelineRaw.split("\n")) pushSha(line);
  } catch {
    // Fail-open: timeline lookup is a token-saving optimization, never a blocker.
  }
  try {
    const commitsRaw = runText(
      "gh",
      [
        "api",
        `repos/${targetRepo}/pulls/${prNumber}/commits?per_page=50`,
        "--jq",
        "[.[].sha] | reverse | .[]",
      ],
      { maxBuffer: 1024 * 1024, trim: "both" },
    );
    for (const line of commitsRaw.split("\n")) pushSha(line);
  } catch {
    // Fail-open on commit list fetch errors.
  }
  return prior.slice(0, 5);
}

interface RawCheckRunRecord {
  status?: string;
  conclusion?: string;
  details_url?: string;
  output?: {
    summary?: string;
    text?: string;
  };
}

function fetchPriorCheckRuns(
  targetRepo: string,
  prNumber: string,
  headSha: string,
  checkName: string,
): PriorCheckRun[] {
  const encodedName = encodeURIComponent(checkName);
  const appId = process.env.CLAWSWEEPER_CHECK_APP_ID?.trim();
  const appFilter = appId && /^\d+$/.test(appId) ? `&app_id=${appId}` : "";
  const results: PriorCheckRun[] = [];
  for (const sha of collectPriorPrShas(targetRepo, prNumber, headSha)) {
    try {
      const raw = runText(
        "gh",
        [
          "api",
          `repos/${targetRepo}/commits/${sha}/check-runs?check_name=${encodedName}${appFilter}&filter=latest`,
          "--jq",
          ".check_runs",
        ],
        { maxBuffer: 1024 * 1024, trim: "both" },
      );
      const parsed = JSON.parse(raw) as RawCheckRunRecord[];
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        results.push({
          sha,
          status: item.status ?? "",
          conclusion: item.conclusion ?? "",
          summary: item.output?.summary ?? "",
          text: item.output?.text ?? "",
          detailsUrl: item.details_url ?? "",
        });
      }
    } catch {
      // Fail-open per commit.
    }
  }
  return results;
}

function preflightCommand(args: Args): void {
  const targetDir = resolve(argString(args, "target_dir", "."));
  const baseSha = assertSha(argString(args, "base_sha", ""), "base_sha");
  const headSha = assertSha(argString(args, "head_sha", ""), "head_sha");
  const targetRepo = argString(args, "target_repo", "");
  const prNumber = argString(args, "pr_number", "");
  const checkName = argString(args, "check_name", "agent-review");
  const priorChecksJson = argString(args, "prior_checks_json", "");
  const diffText = runText(
    "git",
    [
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--ignore-submodules=none",
      "--full-index",
      `${baseSha}..${headSha}`,
    ],
    {
      cwd: targetDir,
      maxBuffer: 16 * 1024 * 1024,
      trim: "none",
    },
  );
  let priorChecks: PriorCheckRun[] = [];
  if (priorChecksJson) {
    priorChecks = JSON.parse(readFileSync(priorChecksJson, "utf8")) as PriorCheckRun[];
  } else if (targetRepo && prNumber && !argBool(args, "skip_prior_checks")) {
    priorChecks = fetchPriorCheckRuns(requireTargetRepo(targetRepo), prNumber, headSha, checkName);
  }
  const decision = evaluatePrPreflight(diffText, priorChecks);
  const promptOut = argString(args, "prompt_out", "");
  if (promptOut) {
    ensureDir(dirname(resolve(promptOut)));
    writeFileSync(resolve(promptOut), decision.promptContext, "utf8");
  }
  console.log(JSON.stringify(decision, null, 2));
}

function collectMarkdownFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectMarkdownFiles(path));
    else if (entry.isFile() && path.endsWith(".md")) files.push(path);
  }
  return files;
}

interface CommitReportSummary {
  path: string;
  sha: string;
  repository: string;
  author: string;
  result: string;
  confidence: string;
  highestSeverity: string;
  checkConclusion: string;
  commitAuthoredAt: string;
  commitCommittedAt: string;
  reviewedAt: string;
  sortTime: number;
}

interface CommitFindingDispatch {
  sha: string;
  targetRepo: string;
  reportPath: string;
  reportUrl: string;
  highestSeverity: string;
  checkConclusion: string;
}

function parseDateMs(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
}

export function parseCommitReportSince(value: string, now = new Date()): Date {
  const trimmed = value
    .trim()
    .toLowerCase()
    .replace(/^last\s+/, "");
  if (!trimmed) throw new Error("Missing --since value");
  const match = trimmed.match(
    /^(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks)(?:\s+ago)?$/,
  );
  if (match) {
    const amount = Number(match[1]);
    const unit = match[2] ?? "";
    const multiplier = unit.startsWith("m")
      ? 60_000
      : unit.startsWith("h")
        ? 60 * 60_000
        : unit.startsWith("d")
          ? 24 * 60 * 60_000
          : 7 * 24 * 60 * 60_000;
    return new Date(now.getTime() - amount * multiplier);
  }
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) return new Date(parsed);
  throw new Error(`Invalid --since value: ${value}`);
}

function commitReportTime(frontMatter: Record<string, string | string[] | undefined>): number {
  return (
    parseDateMs(frontMatter.commit_committed_at as string | undefined) ??
    parseDateMs(frontMatter.commit_authored_at as string | undefined) ??
    parseDateMs(frontMatter.reviewed_at as string | undefined) ??
    0
  );
}

function readCommitReportSummary(path: string): CommitReportSummary | undefined {
  const markdown = readFileSync(path, "utf8");
  const { frontMatter } = splitFrontMatter(markdown);
  const sha = frontMatter.sha;
  if (!sha || !/^[0-9a-f]{40}$/i.test(sha)) return undefined;
  return {
    path,
    sha,
    repository: frontMatter.repository ?? "unknown",
    author: frontMatter.author ?? "unknown",
    result: frontMatter.result ?? "unknown",
    confidence: frontMatter.confidence ?? "unknown",
    highestSeverity: frontMatter.highest_severity ?? "unknown",
    checkConclusion: frontMatter.check_conclusion ?? "unknown",
    commitAuthoredAt: frontMatter.commit_authored_at ?? "",
    commitCommittedAt: frontMatter.commit_committed_at ?? "",
    reviewedAt: frontMatter.reviewed_at ?? "",
    sortTime: commitReportTime(frontMatter),
  };
}

function isCommitReportPath(path: string): boolean {
  return /(^|\/)commits\/[0-9a-f]{40}\.md$/i.test(path.replaceAll("\\", "/"));
}

function reportsCommand(args: Args): void {
  const recordsDir = resolve(argString(args, "records_dir", "records"));
  const since = typeof args.since === "string" ? parseCommitReportSince(args.since).getTime() : 0;
  const repository = argString(args, "repo", "");
  const author = argString(args, "author", "").toLowerCase();
  const findingsOnly = argBool(args, "findings");
  const nonCleanOnly = argBool(args, "non_clean");
  const json = argBool(args, "json");
  const reports = collectMarkdownFiles(recordsDir)
    .filter(isCommitReportPath)
    .map(readCommitReportSummary)
    .filter((report): report is CommitReportSummary => Boolean(report))
    .filter((report) => !since || report.sortTime >= since)
    .filter((report) => !repository || report.repository === repository)
    .filter((report) => !author || report.author.toLowerCase().includes(author))
    .filter((report) => !findingsOnly || report.result === "findings")
    .filter(
      (report) =>
        !nonCleanOnly ||
        (report.result !== "nothing_found" && report.result !== "skipped_non_code"),
    )
    .sort((left, right) => right.sortTime - left.sortTime || left.sha.localeCompare(right.sha));

  if (json) {
    console.log(JSON.stringify(reports, null, 2));
    return;
  }

  if (!reports.length) {
    console.log("No commit reports matched.");
    return;
  }

  console.log(`Found ${reports.length} commit report(s).`);
  for (const report of reports) {
    const time =
      report.commitCommittedAt || report.commitAuthoredAt || report.reviewedAt || "unknown";
    console.log(
      [
        report.sha.slice(0, 12),
        report.result.padEnd(16),
        report.highestSeverity.padEnd(8),
        report.checkConclusion.padEnd(9),
        time,
        report.author,
        relative(process.cwd(), report.path),
      ].join("  "),
    );
  }
}

function copyArtifactsCommand(args: Args): void {
  const artifactDir = resolve(argString(args, "artifact_dir", "commit-artifacts"));
  const recordsDir = resolve(argString(args, "records_dir", "records"));
  let copied = 0;
  for (const file of collectMarkdownFiles(artifactDir)) {
    const relativePath = relative(artifactDir, file);
    const destination = join(recordsDir, relativePath);
    ensureDir(dirname(destination));
    writeFileSync(destination, readFileSync(file, "utf8"), "utf8");
    copied += 1;
  }
  console.log(`copied=${copied}`);
}

function boolString(value: string): boolean {
  return /^(?:true|1|yes|on)$/i.test(value.trim());
}

function githubRunUrl(): string {
  const server = process.env.GITHUB_SERVER_URL || "https://github.com";
  const repository = process.env.GITHUB_REPOSITORY || "";
  const runId = process.env.GITHUB_RUN_ID || "";
  return repository && runId ? `${server}/${repository}/actions/runs/${runId}` : "";
}

function dispatchPayload(dispatch: CommitFindingDispatch, reportRepo: string): string {
  return `${JSON.stringify({
    event_type: "clawsweeper_commit_finding",
    client_payload: {
      target_repo: dispatch.targetRepo,
      commit_sha: dispatch.sha,
      report_repo: reportRepo,
      report_path: dispatch.reportPath,
      report_url: dispatch.reportUrl,
      highest_severity: dispatch.highestSeverity,
      check_conclusion: dispatch.checkConclusion,
      source_run_url: githubRunUrl(),
      enabled: true,
    },
  })}\n`;
}

function workflowDispatchArgs(
  dispatch: CommitFindingDispatch,
  reportRepo: string,
  workflow: string,
): string[] {
  return [
    "workflow",
    "run",
    workflow,
    "--repo",
    "PLACEHOLDER",
    "-f",
    "enabled=true",
    "-f",
    `target_repo=${dispatch.targetRepo}`,
    "-f",
    `commit_sha=${dispatch.sha}`,
    "-f",
    `report_repo=${reportRepo}`,
    "-f",
    `report_path=${dispatch.reportPath}`,
    "-f",
    `report_url=${dispatch.reportUrl}`,
  ];
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function dispatchFailureError(
  options: { dispatch: CommitFindingDispatch; repairRepo: string },
  result: { stdout?: string | null; stderr?: string | null; error?: Error },
): Error & { stdout: string; stderr: string } {
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  const detail = stderr || stdout || result.error?.message || "unknown gh error";
  return Object.assign(
    new Error(`failed to dispatch ${options.dispatch.sha} to ${options.repairRepo}: ${detail}`),
    { stdout, stderr },
  );
}

function dispatchCommitFinding(options: {
  dispatch: CommitFindingDispatch;
  mode: string;
  reportRepo: string;
  repairRepo: string;
  workflow: string;
}): void {
  const commandArgs =
    options.mode === "repository_dispatch"
      ? ["api", `repos/${options.repairRepo}/dispatches`, "--method", "POST", "--input", "-"]
      : workflowDispatchArgs(options.dispatch, options.reportRepo, options.workflow).map((arg) =>
          arg === "PLACEHOLDER" ? options.repairRepo : arg,
        );
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = spawnSync("gh", commandArgs, {
      input:
        options.mode === "repository_dispatch"
          ? dispatchPayload(options.dispatch, options.reportRepo)
          : undefined,
      encoding: "utf8",
      env: process.env,
    });
    if (result.status === 0) return;

    const error = dispatchFailureError(options, result);
    const retryKind = ghRetryKind(error);
    if (attempt >= maxAttempts - 1 || retryKind === "none") throw error;

    const waitMs = ghRetryWaitMs(retryKind, attempt);
    console.warn(
      `dispatch failed with ${retryKind} GitHub error; retrying in ${Math.round(waitMs / 1000)}s`,
    );
    sleepSync(waitMs);
  }
}

function dispatchFindingsCommand(args: Args): void {
  const enabled = argString(args, "enabled", "true");
  if (!boolString(enabled)) {
    console.log("commit finding dispatch disabled");
    return;
  }

  const artifactDir = resolve(argString(args, "artifact_dir", "commit-artifacts"));
  const repairRepo = argString(args, "repair_repo", "openclaw/clawsweeper");
  const dispatchMode = argString(args, "dispatch_mode", "workflow_dispatch");
  const repairWorkflow = argString(args, "repair_workflow", "repair-commit-finding-intake.yml");
  const reportRepo = argString(
    args,
    "report_repo",
    process.env.GITHUB_REPOSITORY || "openclaw/clawsweeper",
  );
  const reportBaseUrl = argString(
    args,
    "report_base_url",
    `https://github.com/${reportRepo}/blob/main`,
  );
  const dryRun = argBool(args, "dry_run");
  const dispatches: CommitFindingDispatch[] = [];

  for (const file of collectMarkdownFiles(artifactDir).filter(isCommitReportPath)) {
    const markdown = readFileSync(file, "utf8");
    const { frontMatter } = splitFrontMatter(markdown);
    if (frontMatter.result !== "findings") continue;
    const sha = frontMatter.sha;
    const targetRepo = frontMatter.repository;
    if (!sha || !/^[0-9a-f]{40}$/i.test(sha) || !targetRepo) continue;
    const artifactRelativePath = relative(artifactDir, file).replaceAll("\\", "/");
    const reportPath = `records/${artifactRelativePath}`;
    dispatches.push({
      sha: sha.toLowerCase(),
      targetRepo,
      reportPath,
      reportUrl: `${reportBaseUrl.replace(/\/$/, "")}/${reportPath}`,
      highestSeverity: frontMatter.highest_severity ?? "unknown",
      checkConclusion: frontMatter.check_conclusion ?? "neutral",
    });
  }

  if (!dispatches.length) {
    console.log("No commit finding reports to dispatch.");
    return;
  }

  for (const dispatch of dispatches) {
    if (dryRun) {
      if (dispatchMode === "repository_dispatch") {
        console.log(dispatchPayload(dispatch, reportRepo).trim());
      } else {
        const commandArgs = workflowDispatchArgs(dispatch, reportRepo, repairWorkflow).map((arg) =>
          arg === "PLACEHOLDER" ? repairRepo : arg,
        );
        console.log(`gh ${commandArgs.join(" ")}`);
      }
    } else {
      dispatchCommitFinding({
        dispatch,
        mode: dispatchMode,
        reportRepo,
        repairRepo,
        workflow: repairWorkflow,
      });
      console.log(`dispatched ${dispatch.targetRepo}@${dispatch.sha} to ${repairRepo}`);
    }
  }
}

export function main(argv = process.argv.slice(2)): void {
  const args = parseArgs(argv);
  const command = args._[0] ?? "review";
  if (command === "review") reviewCommand(args);
  else if (command === "classify") classifyCommand(args);
  else if (command === "filter-sync-merges") filterSyncMergesCommand(args);
  else if (command === "publish-check") publishCheckCommand(args);
  else if (command === "set-check") setCheckCommand(args);
  else if (command === "preflight") preflightCommand(args);
  else if (command === "reports") reportsCommand(args);
  else if (command === "copy-artifacts") copyArtifactsCommand(args);
  else if (command === "dispatch-findings") dispatchFindingsCommand(args);
  else {
    console.error(`Unknown command: ${command}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
