import { createHash } from "node:crypto";

// Raise the version when the id covers something new, so that older approvals are not reused.
export const CODE_PATCH_ID_MARKER_PREFIX = "<!-- clawsweeper:v2 code_patch_id=";
const CODE_PATCH_ID_MARKER_RE = /<!--\s*clawsweeper:v2\s+code_patch_id=([0-9a-f]{64})\s*-->/i;

const DOC_ONLY_PATH_RE =
  /(?:^|\/)(?:README|CHANGELOG|LICENSE)(?:\.[^/]+)?$|\.(?:md|mdx|txt|rst|adoc)$/i;
const HYGIENE_DOC_FILE_RE = /\.(?:md|mdx|txt|json|ya?ml|toml|lock)$/i;
const TEST_FILE_RE = /(?:^|\/)(?:test|tests|__tests__|spec|specs)\/|\.(?:test|spec)\.[^/]+$/i;
const CLI_FILE_RE = /(?:^|\/)(?:cli|bin)\b/i;

const DEBUGGER_RE = /^\s*debugger\s*;?\s*$/;
const EMPTY_CATCH_RE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/;
const STRAY_CONSOLE_LOG_RE = /\bconsole\.log\s*\(/;
const SUPPRESSION_COMMENT_RE =
  /(?:@ts-ignore|@ts-nocheck|(?:eslint|oxlint)-disable(?:-next-line|-line)?)\s*(?:\*\/)?\s*$/;

export interface CanonicalPatchIds {
  patchId: string;
  codePatchId: string;
  codeFiles: string[];
  docsFiles: string[];
  docsOnly: boolean;
  addedLines: number;
  removedLines: number;
}

export interface HygieneFinding {
  code:
    | "debugger_statement"
    | "empty_catch"
    | "unjustified_lint_suppression"
    | "stray_console_log"
    | "oversized_file_churn"
    | "test_bloat_ratio";
  severity: "error" | "warn";
  file: string;
  line: number | null;
  message: string;
  excerpt: string;
}

export interface HygieneScanResult {
  ok: boolean;
  errors: number;
  warnings: number;
  codeAdded: number;
  testAdded: number;
  testToCodeRatio: number;
  filesScanned: number;
  findings: HygieneFinding[];
}

export interface PriorCheckRun {
  sha: string;
  conclusion: string;
  status: string;
  summary: string;
  text: string;
  detailsUrl: string;
}

export interface PrPreflightDecision {
  decision: "carry_forward_approved" | "full_review";
  patchId: string;
  codePatchId: string;
  docsOnly: boolean;
  codeFiles: string[];
  docsFiles: string[];
  carriedFromSha: string | null;
  carriedFromUrl: string | null;
  hygiene: HygieneScanResult;
  promptContext: string;
}

interface ParsedFileDiff {
  path: string;
  isDocOnly: boolean;
  normalizedLines: string[];
  added: number;
  removed: number;
}

interface HygieneFileStat {
  added: number;
  removed: number;
  isTest: boolean;
  isDoc: boolean;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function formatPatchIdMarker(codePatchId: string): string {
  const normalized = codePatchId.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) {
    throw new Error(`Invalid codePatchId: ${codePatchId}`);
  }
  return `${CODE_PATCH_ID_MARKER_PREFIX}${normalized} -->`;
}

export function extractPatchIdMarker(text: string): string | null {
  const match = CODE_PATCH_ID_MARKER_RE.exec(text);
  return match?.[1] ? match[1].toLowerCase() : null;
}

function parseFileDiffs(diffText: string): ParsedFileDiff[] {
  const normalized = diffText.replace(/\r\n/g, "\n");
  const files: ParsedFileDiff[] = [];
  let current: ParsedFileDiff | null = null;

  for (const line of normalized.split("\n")) {
    if (line.startsWith("diff --git ")) {
      if (current) files.push(current);
      const pathMatch = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      const filePath = pathMatch?.[2] ?? line.slice("diff --git ".length).trim();
      current = {
        path: filePath,
        isDocOnly: DOC_ONLY_PATH_RE.test(filePath),
        normalizedLines: [`file:${filePath}`],
        added: 0,
        removed: 0,
      };
      continue;
    }
    if (!current) continue;
    if (
      line.startsWith("index ") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ") ||
      line.startsWith("@@ ")
    ) {
      continue;
    }
    if (line.startsWith("+")) {
      current.added += 1;
      current.normalizedLines.push(line);
    } else if (line.startsWith("-")) {
      current.removed += 1;
      current.normalizedLines.push(line);
    } else if (line.startsWith("rename ") || line.startsWith("Binary files ")) {
      current.normalizedLines.push(line);
    }
  }
  if (current) files.push(current);

  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return files;
}

// The complete diff without what a clean rebase changes: line numbers, and the blob ids of text
// files. A binary file has no content in the diff, so its blob ids stay.
function rebaseStableDiff(diffText: string): string {
  const lines = diffText.split("\n");
  return lines
    .map((line, i) =>
      lines[i + 1]?.startsWith("Binary files ")
        ? line
        : line.replace(/^index \S+/, "index").replace(/^@@ -\S+ \+\S+ @@/, "@@"),
    )
    .join("\n");
}

export function computeCanonicalPatchIds(diffText: string): CanonicalPatchIds {
  const files = parseFileDiffs(diffText);
  const codeFiles: string[] = [];
  const docsFiles: string[] = [];
  const allBlocks: string[] = [];
  let addedLines = 0;
  let removedLines = 0;

  for (const file of files) {
    addedLines += file.added;
    removedLines += file.removed;
    const block = file.normalizedLines.join("\n");
    allBlocks.push(block);
    if (file.isDocOnly) {
      docsFiles.push(file.path);
    } else {
      codeFiles.push(file.path);
    }
  }

  return {
    patchId: sha256Hex(allBlocks.join("\n---\n")),
    codePatchId: sha256Hex(rebaseStableDiff(diffText)),
    codeFiles,
    docsFiles,
    docsOnly: files.length > 0 && codeFiles.length === 0,
    addedLines,
    removedLines,
  };
}

function extractTrailingComment(line: string): string {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
    return trimmed;
  }
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (quote) {
      if (ch === "\\") {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "/" && (line[i + 1] === "/" || line[i + 1] === "*")) {
      return line.slice(i);
    }
  }
  return "";
}

function hasUnjustifiedSuppression(line: string, isTest: boolean): boolean {
  if (isTest && /^[+-](?:\s|$)/.test(line)) return false;
  const comment = extractTrailingComment(line);
  return comment.length > 0 && SUPPRESSION_COMMENT_RE.test(comment);
}

export function scanPrDiffHygiene(
  diffText: string,
  maxAddedLinesPerFile = 400,
  maxTestToCodeRatio = 3.0,
): HygieneScanResult {
  const normalized = diffText.replace(/\r\n/g, "\n");
  const findings: HygieneFinding[] = [];
  const fileStats = new Map<string, HygieneFileStat>();
  let currentFile: string | null = null;
  let currentLine = 0;

  for (const line of normalized.split("\n")) {
    if (line.startsWith("diff --git ")) {
      const m = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
      currentFile = m?.[2] ?? line.slice("diff --git ".length).trim();
      currentLine = 0;
      if (!fileStats.has(currentFile)) {
        fileStats.set(currentFile, {
          added: 0,
          removed: 0,
          isTest: TEST_FILE_RE.test(currentFile),
          isDoc: HYGIENE_DOC_FILE_RE.test(currentFile),
        });
      }
      continue;
    }
    if (!currentFile) continue;
    if (line.startsWith("@@ ")) {
      const m = /\+(\d+)/.exec(line);
      currentLine = m?.[1] ? Number.parseInt(m[1], 10) : 0;
      continue;
    }
    if (line.startsWith("+++ ") || line.startsWith("--- ")) continue;

    const stats = fileStats.get(currentFile);
    if (!stats) continue;

    if (line.startsWith("+")) {
      const content = line.slice(1);
      stats.added += 1;
      if (!stats.isDoc) {
        const isCli = CLI_FILE_RE.test(currentFile);
        const excerpt = content.trim().slice(0, 120);
        const lineNum = currentLine > 0 ? currentLine : null;
        if (DEBUGGER_RE.test(content)) {
          findings.push({
            code: "debugger_statement",
            severity: "error",
            file: currentFile,
            line: lineNum,
            message: "Added debugger statement",
            excerpt,
          });
        }
        if (!stats.isTest && EMPTY_CATCH_RE.test(content)) {
          findings.push({
            code: "empty_catch",
            severity: "error",
            file: currentFile,
            line: lineNum,
            message: "Added empty catch block swallowing errors silently",
            excerpt,
          });
        }
        if (hasUnjustifiedSuppression(content, stats.isTest)) {
          findings.push({
            code: "unjustified_lint_suppression",
            severity: "error",
            file: currentFile,
            line: lineNum,
            message: "Added lint/type suppression without a trailing rationale (-- reason)",
            excerpt,
          });
        }
        if (!stats.isTest && !isCli && STRAY_CONSOLE_LOG_RE.test(content)) {
          findings.push({
            code: "stray_console_log",
            severity: "warn",
            file: currentFile,
            line: lineNum,
            message: "Added console.log in non-CLI library code",
            excerpt,
          });
        }
      }
      if (currentLine > 0) currentLine += 1;
    } else if (line.startsWith("-")) {
      stats.removed += 1;
    } else if (line.startsWith(" ") && currentLine > 0) {
      currentLine += 1;
    }
  }

  let codeAdded = 0;
  let testAdded = 0;
  for (const [file, st] of fileStats.entries()) {
    if (st.isDoc) continue;
    if (st.isTest) {
      testAdded += st.added;
    } else {
      codeAdded += st.added;
      if (st.added > maxAddedLinesPerFile) {
        findings.push({
          code: "oversized_file_churn",
          severity: "warn",
          file,
          line: null,
          message: `Added ${st.added} lines in one non-test file (cap ${maxAddedLinesPerFile}); consider decomposing`,
          excerpt: "",
        });
      }
    }
  }

  const testToCodeRatio =
    codeAdded > 0 ? Math.round((testAdded / codeAdded) * 100) / 100 : testAdded > 0 ? testAdded : 0;
  if (codeAdded >= 20 && testToCodeRatio > maxTestToCodeRatio) {
    findings.push({
      code: "test_bloat_ratio",
      severity: "warn",
      file: "(diff)",
      line: null,
      message: `Test/code added-line ratio is ${testToCodeRatio} (${testAdded}/${codeAdded}, cap ${maxTestToCodeRatio})`,
      excerpt: "",
    });
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warn").length;
  return {
    ok: errors === 0,
    errors,
    warnings,
    codeAdded,
    testAdded,
    testToCodeRatio,
    filesScanned: fileStats.size,
    findings,
  };
}

function formatHygienePromptContext(hygiene: HygieneScanResult): string {
  if (hygiene.findings.length === 0) return "";
  const lines = [
    "Deterministic pre-review hygiene findings (0-LLM preflight — verify whether any are real issues):",
  ];
  for (const finding of hygiene.findings.slice(0, 12)) {
    const loc = finding.line ? `${finding.file}:${finding.line}` : finding.file;
    lines.push(`- [${finding.severity}] ${finding.code} at ${loc}: ${finding.message}`);
  }
  return lines.join("\n");
}

export function evaluatePrPreflight(
  diffText: string,
  priorChecks: PriorCheckRun[],
  maxAddedLinesPerFile = 400,
  maxTestToCodeRatio = 3.0,
): PrPreflightDecision {
  const patch = computeCanonicalPatchIds(diffText);
  const hygiene = scanPrDiffHygiene(diffText, maxAddedLinesPerFile, maxTestToCodeRatio);

  // Bytes that are not UTF-8 all become U+FFFD, so different diffs could look the same.
  if (patch.codeFiles.length > 0 && !diffText.includes("\uFFFD")) {
    for (const prior of priorChecks) {
      if (prior.status !== "completed" || prior.conclusion !== "success") continue;
      const priorPatchId = extractPatchIdMarker(prior.text);
      if (priorPatchId && priorPatchId === patch.codePatchId) {
        return {
          decision: "carry_forward_approved",
          patchId: patch.patchId,
          codePatchId: patch.codePatchId,
          docsOnly: patch.docsOnly,
          codeFiles: patch.codeFiles,
          docsFiles: patch.docsFiles,
          carriedFromSha: prior.sha,
          carriedFromUrl: prior.detailsUrl || null,
          hygiene,
          promptContext: "",
        };
      }
    }
  }

  return {
    decision: "full_review",
    patchId: patch.patchId,
    codePatchId: patch.codePatchId,
    docsOnly: patch.docsOnly,
    codeFiles: patch.codeFiles,
    docsFiles: patch.docsFiles,
    carriedFromSha: null,
    carriedFromUrl: null,
    hygiene,
    promptContext: formatHygienePromptContext(hygiene),
  };
}
