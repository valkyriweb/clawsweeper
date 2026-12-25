import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { runText } from "./command.js";
import { formatPatchIdMarker } from "./pr-preflight.js";

type CheckConclusion = "success" | "failure" | "neutral" | "timed_out" | "cancelled";

export interface CommitReviewFrontMatter {
  [key: string]: string | string[] | undefined;
  sha?: string;
  repository?: string;
  author?: string;
  commit_authored_at?: string;
  commit_committed_at?: string;
  result?: string;
  confidence?: string;
  highest_severity?: string;
  check_conclusion?: string;
  reviewed_at?: string;
}

interface PublishCheckOptions {
  targetRepo: string;
  reportRepo: string;
  reportBaseUrl?: string;
  reportPath: string;
  reportRelativePath: string;
  sha: string;
  checkName: string;
  // Gate mode for the per-PR `agent-review` check: any result other than a
  // completed review (failed, inconclusive, timed out, unknown) concludes
  // `failure` so a broken review never passes a required check.
  failClosed?: boolean;
  rerunHint?: string;
  detailsUrl?: string;
  codePatchId?: string;
}

export interface CheckRunUpdate {
  targetRepo: string;
  sha: string;
  checkName: string;
  status: "in_progress" | "completed";
  conclusion?: CheckConclusion;
  title: string;
  summary: string;
  text?: string;
  detailsUrl?: string;
  payloadPath: string;
}

function run(command: string, commandArgs: string[]): string {
  return runText(command, commandArgs);
}

export function splitFrontMatter(markdown: string): {
  frontMatter: CommitReviewFrontMatter;
  body: string;
} {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) return { frontMatter: {}, body: markdown };
  const frontMatter: CommitReviewFrontMatter = {};
  for (const line of (match[1] ?? "").split("\n")) {
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!keyMatch) continue;
    const key = keyMatch[1] ?? "";
    let value = keyMatch[2] ?? "";
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      try {
        value = JSON.parse(value);
      } catch {
        value = value.slice(1, -1);
      }
    }
    frontMatter[key] = value;
  }
  return { frontMatter, body: markdown.slice(match[0].length) };
}

export function checkConclusionForFrontMatter(
  frontMatter: CommitReviewFrontMatter,
): CheckConclusion {
  if (frontMatter.check_conclusion) {
    const conclusion = frontMatter.check_conclusion;
    if (
      conclusion === "success" ||
      conclusion === "failure" ||
      conclusion === "neutral" ||
      conclusion === "timed_out"
    ) {
      return conclusion;
    }
  }
  if (frontMatter.result === "nothing_found") return "success";
  if (frontMatter.result === "skipped_non_code") return "success";
  if (frontMatter.result === "findings") {
    return frontMatter.highest_severity === "critical" || frontMatter.highest_severity === "high"
      ? "failure"
      : "neutral";
  }
  return "neutral";
}

export function failClosedConclusion(frontMatter: CommitReviewFrontMatter): CheckConclusion {
  if (frontMatter.result === "nothing_found" || frontMatter.result === "skipped_non_code") {
    return "success";
  }
  // Severity only: the model writes check_conclusion while reading untrusted PR text.
  if (frontMatter.result === "findings") {
    const severity = frontMatter.highest_severity;
    return severity === "low" || severity === "info" ? "neutral" : "failure";
  }
  return "failure";
}

function reportTitle(frontMatter: CommitReviewFrontMatter): string {
  const result = frontMatter.result ?? "inconclusive";
  if (result === "nothing_found") return "Commit review: nothing found";
  if (result === "findings") return "Commit review: findings";
  if (result === "failed") return "Commit review failed";
  return "Commit review inconclusive";
}

const SUMMARY_BODY_CHARS = 6000;
// GitHub's limit for output.text is 65,535 characters; counting bytes is safe either way.
const CHECK_TEXT_MAX_BYTES = 65_000;

function reportBody(markdown: string): string {
  return splitFrontMatter(markdown)
    .body.replace(/^# .+$/m, "")
    .trim();
}

/** The part of the review that does not fit the summary, cut to `maxBytes`. */
function reportOverflow(rest: string, maxBytes: number): string {
  // Review text must not be able to add a trusted (HTML comment) marker.
  const overflow = Buffer.from(rest.replaceAll("<!--", "&lt;!--"));
  if (overflow.length <= maxBytes) return overflow.toString("utf8");
  const notice = "\n\n_Review cut here: it is longer than GitHub allows on a check run._";
  const kept = overflow.subarray(0, maxBytes - Buffer.byteLength(notice)).toString("utf8");
  return `${kept.replace(/\uFFFD+$/, "")}${notice}`;
}

function checkRunsForCommit(targetRepo: string, sha: string, name: string): { id?: number }[] {
  const encodedName = encodeURIComponent(name);
  // Only this App's runs can be PATCHed; another app's same-named check is not ours.
  const appId = process.env.CLAWSWEEPER_CHECK_APP_ID?.trim();
  const appFilter = appId && /^\d+$/.test(appId) ? `&app_id=${appId}` : "";
  try {
    const raw = run("gh", [
      "api",
      `repos/${targetRepo}/commits/${sha}/check-runs?check_name=${encodedName}${appFilter}`,
      "--jq",
      ".check_runs",
    ]);
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as { id?: number }[]) : [];
  } catch {
    return [];
  }
}

export function commitReportUrl(options: {
  reportRepo: string;
  reportBaseUrl?: string;
  reportRelativePath: string;
}): string {
  const base = options.reportBaseUrl || `https://github.com/${options.reportRepo}/blob/main`;
  return `${base.replace(/\/$/, "")}/${options.reportRelativePath}`;
}

export function upsertCheckRun(update: CheckRunUpdate): void {
  const payload: Record<string, unknown> = {
    name: update.checkName,
    head_sha: update.sha,
    status: update.status,
    output: {
      title: update.title,
      summary: update.summary,
      ...(update.text ? { text: update.text } : {}),
    },
  };
  if (update.detailsUrl) payload.details_url = update.detailsUrl;
  if (update.status === "completed") {
    payload.conclusion = update.conclusion ?? "failure";
    payload.completed_at = new Date().toISOString();
  } else {
    payload.started_at = new Date().toISOString();
  }
  writeFileSync(update.payloadPath, JSON.stringify(payload, null, 2), "utf8");
  const existing = checkRunsForCommit(update.targetRepo, update.sha, update.checkName).find(
    (checkRun) => checkRun.id,
  );
  if (existing?.id) {
    run("gh", [
      "api",
      `repos/${update.targetRepo}/check-runs/${existing.id}`,
      "--method",
      "PATCH",
      "--input",
      update.payloadPath,
    ]);
  } else {
    run("gh", [
      "api",
      `repos/${update.targetRepo}/check-runs`,
      "--method",
      "POST",
      "--input",
      update.payloadPath,
    ]);
  }
}

export function publishCheckFromReport(options: PublishCheckOptions): void {
  const markdown = readFileSync(options.reportPath, "utf8");
  const { frontMatter } = splitFrontMatter(markdown);
  const conclusion = options.failClosed
    ? failClosedConclusion(frontMatter)
    : checkConclusionForFrontMatter(frontMatter);
  const reportUrl = options.detailsUrl || commitReportUrl(options);
  const hint = conclusion === "failure" && options.rerunHint ? `\n\n${options.rerunHint}` : "";
  const marker = options.codePatchId ? `\n${formatPatchIdMarker(options.codePatchId)}` : "";
  const body = reportBody(markdown);
  // Do not split a surrogate pair: an unpaired half is lost in the published text.
  const splitAt = body.slice(0, SUMMARY_BODY_CHARS).replace(/[\uD800-\uDBFF]$/, "").length;
  const summary = body.slice(0, splitAt) || reportTitle(frontMatter);
  // An ordinary commit check links to its full stored report. A PR check has no
  // other copy of the review, so the rest goes in the check text.
  const continues = Boolean(options.failClosed) && body.length > splitAt;
  const more = continues ? "\n\n_The review continues in the details below._" : "";
  // The patch marker comes before any review text: the first marker is the one read back.
  const head = `Report: ${reportUrl}${marker}`;
  const overflow = continues
    ? `\n\n${reportOverflow(body.slice(splitAt), CHECK_TEXT_MAX_BYTES - Buffer.byteLength(head))}`
    : "";
  upsertCheckRun({
    targetRepo: options.targetRepo,
    sha: options.sha,
    checkName: options.checkName,
    status: "completed",
    conclusion,
    title: reportTitle(frontMatter),
    summary: `${summary}${more}${hint}`.slice(0, 6500),
    text: `${head}${overflow}`,
    detailsUrl: reportUrl,
    payloadPath: join(
      dirname(options.reportPath),
      `${basename(options.reportPath, ".md")}.check-run.json`,
    ),
  });
}
