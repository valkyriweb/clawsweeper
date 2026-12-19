import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";

const tmpPrefix = join(tmpdir(), "clawsweeper-test-");

function readWorkflowFixture(name: string): string {
  const activePath = join(".github", "workflows", name);
  if (existsSync(activePath)) return readFileSync(activePath, "utf8");
  return readFileSync(join(".github", "workflows", "_disabled", name), "utf8");
}

import {
  applyDecisionPriority,
  auditFromSnapshot,
  auditHasStrictFailures,
  auditHealthSection,
  canPatchReviewComment,
  trimBotCommentHistory,
  closeReasonApplyAgeSkipReason,
  closeReasonsArg,
  closingPullRequestReferenceTarget,
  compactMappedSlice,
  compactMappedWindow,
  codexEnv,
  dashboardClosedAt,
  fixedPullRequestFromCommitPullsForTest,
  formatRecentClosedRows,
  githubContextWindowPlan,
  ghPagedContextWindow,
  githubPaginatedPath,
  ghRetryKind,
  hotIntakeRecencyMs,
  buildClaudeReviewPromptForTest,
  codexFailureDecision,
  isCodexReviewCommentBody,
  isCodexTimeoutError,
  itemSnapshotHashForTest,
  isGitHubNotFoundError,
  isGitHubCommitPullLookupMiss,
  isGitHubRequiresAuthenticationError,
  isLockedConversationCommentError,
  isProtectedItem,
  itemNumbersArg,
  lockedConversationApplyReason,
  openClosingPullRequestApplyReason,
  parseGhJson,
  parseGhJsonLines,
  parseDecision,
  protectedLabels,
  resolveReviewProvider,
  runClaude,
  runClaudeCode,
  runPi,
  runReview,
  type ClaudeBridgePostFn,
  type ReviewOutputReceipt,
  parsePiFinalStopReason,
  reviewRuntimeFromOutputReceipt,
  type SpawnFn,
  renderEvidenceEntry,
  reviewFailureReasonForSummary,
  shouldEscalateCodexTimeout,
  nextReviewTimeoutEscalated,
  effectiveCodexTimeoutMs,
  codexStartupTimeoutMs,
  reviewInactivityTimeoutMs,
  reviewMaxTotalMs,
  codexTimeoutKind,
  CODEX_STARTUP_TIMEOUT_MS,
  REVIEW_INACTIVITY_TIMEOUT_MS,
  REVIEW_MAX_TOTAL_MS,
  REVIEW_TIMEOUT_ESCALATED_MS,
  renderReviewTimeoutComment,
  realBehaviorProofSufficientLabelsForTest,
  relatedTitleSearchTerms,
  renderReviewStartStatusComment,
  reviewArtifactDestination,
  reviewAutomationMarkersFromReport,
  reviewActionForDecision,
  reviewPriority,
  renderReviewCommentFromReport,
  renderWorkPlanFromReport,
  reviewDecisionSchemaText,
  reviewClaudePromptTemplate,
  reviewPromptTelemetryForTest,
  reviewPromptTemplate,
  runCodexForTest,
  runtimeBudgetExceeded,
  safeOutputTail,
  sameAuthorCounterpartApplyReason,
  sanitizePublicSelfReferences,
  appendFloorBackfillCandidateNumbersForTest,
  selectDueCandidateNumbersForTest,
  shardItemNumbers,
  shouldStopSaturatedPlanScan,
  shouldSyncReviewComment,
  shouldReviewItem,
  isReviewCommentOnlyUpdate,
  shouldRetryGh,
  shouldPlanItem,
  telegramVisibleProofLabelsForTest,
  validateCloseDecision,
} from "../dist/clawsweeper.js";
import {
  checkConclusionForFrontMatter,
  commitReportUrl,
  failClosedConclusion,
} from "../dist/commit-checks.js";
import { skippedNonCodeReport } from "../dist/commit-classifier.js";
import {
  commitReportRelativePath,
  isReviewableCommitPath,
  parseCommitReportSince,
  parseCoAuthors,
} from "../dist/commit-sweeper.js";
import { parseArgs as parseClawsweeperArgs } from "../dist/clawsweeper-args.js";
import { AUTOMATION_LIMITS } from "../dist/limits.js";

function item(overrides = {}) {
  return {
    repo: "openclaw/openclaw",
    number: 123,
    kind: "issue",
    title: "Sample item",
    url: "https://github.com/openclaw/openclaw/issues/123",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    author: "contributor",
    authorAssociation: "NONE",
    labels: [],
    ...overrides,
  };
}

function closeDecision(overrides = {}) {
  return {
    decision: "close",
    closeReason: "implemented_on_main",
    confidence: "high",
    summary: "Current main already implements this.",
    changeSummary: "Requests confirmation that the feature works on current main.",
    evidence: [
      {
        label: "implementation",
        detail: "The feature is present in source.",
        file: "src/example.ts",
        line: 12,
        command: null,
        sha: "abcdef1234567890",
      },
      {
        label: "git history provenance",
        detail: "git blame traces the implemented line to abcdef1234567890.",
        file: "src/example.ts",
        line: 12,
        command: "git blame -L 12,12 -- src/example.ts",
        sha: "abcdef1234567890",
      },
      {
        label: "release provenance",
        detail: "The fix is on current main and no containing release tag was found.",
        file: null,
        line: null,
        command: "git tag --contains abcdef1234567890",
        sha: "abcdef1234567890",
      },
    ],
    likelyOwners: [
      {
        person: "@alice",
        role: "introduced behavior",
        reason: "git blame points the relevant implementation line at abcdef1234567890.",
        commits: ["abcdef1234567890"],
        files: ["src/example.ts"],
        confidence: "high",
      },
      {
        person: "@bob",
        role: "recent maintainer",
        reason: "Recent adjacent commits changed the same code path.",
        commits: ["1234567890abcdef"],
        files: ["src/example.ts"],
        confidence: "medium",
      },
    ],
    risks: [],
    bestSolution: "Keep the implementation as-is.",
    itemCategory: "bug",
    reproductionStatus: "reproduced",
    reproductionConfidence: "high",
    requiresNewFeature: false,
    requiresNewConfigOption: false,
    requiresProductDecision: false,
    reproductionAssessment:
      "Yes. Current main can be checked by inspecting src/example.ts and git blame evidence.",
    solutionAssessment:
      "Yes. Keeping the implementation as-is is the narrowest maintainable outcome.",
    reviewFindings: [],
    securityReview: {
      status: "not_applicable",
      summary: "No patch security review is needed for this issue cleanup decision.",
      concerns: [],
    },
    realBehaviorProof: {
      status: "not_applicable",
      summary: "Real behavior proof is not required for non-PR issue triage.",
      evidenceKind: "not_applicable",
      needsContributorAction: false,
    },
    telegramVisibleProof: {
      status: "not_needed",
      summary: "This non-PR issue triage does not need Telegram visible proof.",
    },
    overallCorrectness: "not a patch",
    overallConfidenceScore: 0.75,
    fixedRelease: null,
    fixedSha: "abcdef1234567890",
    fixedAt: "2026-04-28T12:00:00Z",
    closeComment: "Closing this as implemented after Codex review.\n\n- Evidence.",
    workCandidate: "none",
    workConfidence: "low",
    workPriority: "low",
    workReason: "Close decisions do not need a fix PR.",
    workPrompt: "",
    workClusterRefs: [],
    workValidation: [],
    workLikelyFiles: [],
    ...overrides,
  };
}

function reviewFinding(overrides = {}) {
  return {
    title: "Missing changelog entry",
    body: "This user-facing fix needs a CHANGELOG.md entry.",
    priority: 3,
    confidenceScore: 0.9,
    file: "src/runtime.ts",
    lineStart: 12,
    lineEnd: 12,
    ...overrides,
  };
}

function changelogReviewDecision(overrides = {}) {
  return closeDecision({
    decision: "keep_open",
    closeReason: "none",
    confidence: "high",
    bestSolution: "Add the required changelog entry before merge.",
    reviewFindings: [reviewFinding({ title: "Add the required changelog entry" })],
    overallCorrectness: "patch is incorrect",
    workCandidate: "queue_fix_pr",
    workConfidence: "high",
    workPriority: "medium",
    workReason: "Add the required changelog entry.",
    workPrompt: "Add a CHANGELOG.md entry.",
    workLikelyFiles: ["CHANGELOG.md"],
    ...overrides,
  });
}

test("githubPaginatedPath requests maximum REST page size by default", () => {
  assert.equal(
    githubPaginatedPath("repos/openclaw/openclaw/issues/123/comments"),
    "repos/openclaw/openclaw/issues/123/comments?per_page=100",
  );
  assert.equal(
    githubPaginatedPath("repos/openclaw/openclaw/issues?state=open&sort=created"),
    "repos/openclaw/openclaw/issues?state=open&sort=created&per_page=100",
  );
  assert.equal(
    githubPaginatedPath("repos/openclaw/openclaw/issues?per_page=50&state=open"),
    "repos/openclaw/openclaw/issues?per_page=50&state=open",
  );
});

test("compactMappedSlice maps only retained prompt entries", () => {
  const mapped: number[] = [];
  const result = compactMappedSlice([1, 2, 3, 4, 5, 6], 4, (value) => {
    mapped.push(value);
    return value * 10;
  });
  assert.deepEqual(result, [
    10,
    20,
    { omitted: 2, note: "middle entries omitted from prompt context" },
    50,
    60,
  ]);
  assert.deepEqual(mapped, [1, 2, 5, 6]);
});

test("compactMappedSlice maps every entry when no compaction is needed", () => {
  const mapped: number[] = [];
  const result = compactMappedSlice([1, 2, 3], 3, (value) => {
    mapped.push(value);
    return value * 10;
  });
  assert.deepEqual(result, [10, 20, 30]);
  assert.deepEqual(mapped, [1, 2, 3]);
});

test("compactMappedWindow marks omitted entries when hydration is already bounded", () => {
  const mapped: number[] = [];
  const result = compactMappedWindow([1, 2, 5, 6], 6, 4, (value) => {
    mapped.push(value);
    return value * 10;
  });
  assert.deepEqual(result, [
    10,
    20,
    { omitted: 2, note: "middle entries omitted from prompt context" },
    50,
    60,
  ]);
  assert.deepEqual(mapped, [1, 2, 5, 6]);
});

test("compactMappedWindow keeps bounded hydrated context when total is larger than limit", () => {
  const mapped: number[] = [];
  const result = compactMappedWindow([1, 2, 99, 100], 100, 4, (value) => {
    mapped.push(value);
    return value;
  });
  assert.deepEqual(result, [
    1,
    2,
    { omitted: 96, note: "middle entries omitted from prompt context" },
    99,
    100,
  ]);
  assert.deepEqual(mapped, [1, 2, 99, 100]);
});

test("githubContextWindowPlan includes prior page when the tail crosses a page boundary", () => {
  assert.deepEqual(githubContextWindowPlan(101, 80), {
    keepStart: 40,
    keepEnd: 40,
    tailFirstPageNumber: 1,
    lastPageNumber: 2,
    tailOffset: 61,
  });
});

test("githubContextWindowPlan keeps large tails to the final page when possible", () => {
  assert.deepEqual(githubContextWindowPlan(3000, 80), {
    keepStart: 40,
    keepEnd: 40,
    tailFirstPageNumber: 30,
    lastPageNumber: 30,
    tailOffset: 60,
  });
});

test("ghPagedContextWindow reuses first page when tail overlaps the head page", () => {
  const fetchedPages: number[] = [];
  const window = ghPagedContextWindow<number>(
    "repos/openclaw/openclaw/issues/123/comments",
    101,
    80,
    {
      page: (_path, page) => {
        fetchedPages.push(page);
        const start = (page - 1) * 100 + 1;
        const end = Math.min(page * 100, 101);
        return Array.from({ length: end - start + 1 }, (_, index) => start + index);
      },
    },
  );

  assert.deepEqual(fetchedPages, [1, 2]);
  assert.deepEqual(window.items, [
    ...Array.from({ length: 40 }, (_, index) => index + 1),
    ...Array.from({ length: 40 }, (_, index) => index + 62),
  ]);
  assert.equal(window.total, 101);
  assert.equal(window.hydrated, 80);
  assert.equal(window.truncated, true);
});

test("ghPagedContextWindow falls back to full pagination when total is missing", () => {
  const window = ghPagedContextWindow<number>(
    "repos/openclaw/openclaw/pulls/123/files",
    undefined,
    80,
    {
      paged: () => [1, 2, 3],
      page: () => {
        throw new Error("page fetch should not be used without a total count");
      },
    },
  );

  assert.deepEqual(window, {
    items: [1, 2, 3],
    total: 3,
    hydrated: 3,
    truncated: false,
  });
});

test("review prompt assets match tracked files", () => {
  assert.equal(reviewPromptTemplate(), readFileSync("prompts/review-item.md", "utf8"));
  assert.deepEqual(
    JSON.parse(reviewDecisionSchemaText()),
    JSON.parse(readFileSync("schema/clawsweeper-decision.schema.json", "utf8")),
  );
});

test("reviewClaudePromptTemplate loads and caches the sibling Claude template", () => {
  const onDisk = readFileSync("prompts/review-item-claude.md", "utf8");
  assert.equal(reviewClaudePromptTemplate(), onDisk);
  // Second call must return the same cached reference.
  assert.equal(reviewClaudePromptTemplate(), reviewClaudePromptTemplate());
});

test("Claude review template strips all sandbox/tool-loop guidance", () => {
  const body = reviewClaudePromptTemplate();
  // Negative-content asserts: catch accidental copy-paste of Codex tool
  // guidance into the Claude path, where no sandbox or mid-flight tools exist.
  const forbidden = [
    "gh issue view",
    "git log",
    "git blame",
    "sandbox",
    "scratch directory",
    "available network",
    "read-only GitHub token",
  ];
  for (const needle of forbidden) {
    assert.equal(
      body.toLowerCase().includes(needle.toLowerCase()),
      false,
      `Claude template must not contain ${JSON.stringify(needle)}`,
    );
  }
});

test("Claude review template keeps the decision-rubric sections verbatim", () => {
  const body = reviewClaudePromptTemplate();
  // Positive-content asserts on stable headings shared with the Codex prompt.
  // These sections define the verdict shape; if they drift, Codex and Claude
  // decisions stop being interchangeable.
  for (const heading of [
    "## Fields",
    "## Reproduction metadata",
    "## Close reasons",
    "## Work lane",
    "## Pull requests",
    "## Close comment format",
  ]) {
    assert.ok(body.includes(heading), `Claude template must contain heading ${heading}`);
  }
  // Spot-check schema-shape lines that must match the Codex rubric verbatim.
  assert.ok(
    body.includes("- `summary` \u2014 verdict and rationale"),
    "Claude template must keep the summary-field rubric line",
  );
  assert.ok(
    body.includes(
      "Return JSON only via the structured-output tool call, matching the output schema.",
    ),
    "Claude template must end on the structured-output-tool return instruction",
  );
});

test("Claude review template size stays within 0.6\u00d7-1.4\u00d7 of the Codex template", () => {
  const codex = reviewPromptTemplate().length;
  const claude = reviewClaudePromptTemplate().length;
  const ratio = claude / codex;
  assert.ok(
    ratio >= 0.6 && ratio <= 1.4,
    `Claude template ${claude}B is ${ratio.toFixed(3)}\u00d7 the Codex template ${codex}B; expected 0.6\u00d7-1.4\u00d7`,
  );
});

test("buildReviewPrompt with Claude template returns matching telemetry-shape keys", () => {
  const context = {
    issue: { number: 321, title: "Claude-path telemetry parity" },
    comments: [],
    timeline: [],
    counts: { comments: 0, timeline: 0 },
  };
  const codexTelemetry = reviewPromptTelemetryForTest(
    item({ title: "Telemetry shape parity" }),
    context,
    git,
  );
  // Same telemetry-shape keys; static prompt length differs because the
  // template differs, but the cost-proxy structure must stay identical so
  // downstream observability does not have to branch on provider.
  assert.deepEqual(Object.keys(codexTelemetry).sort(), [
    "additionalPromptChars",
    "contextChars",
    "promptChars",
    "schemaChars",
    "staticPromptChars",
  ]);
});

test("Codex prompt telemetry remains byte-identical after the Claude builder option lands", () => {
  // Regression guard for slice 4: the parameterised buildReviewPrompt must
  // not change the Codex codepath. If staticPromptChars or any other field
  // drifts here, the Codex defaults shifted and the slice broke its hard
  // boundary ("do not alter Codex's prompt-builder behavior").
  const context = {
    issue: { number: 999, title: "Codex parity guard" },
    comments: [{ author: "contributor", body: "Still happens on main." }],
    timeline: [],
    counts: { comments: 1, timeline: 0 },
  };
  const telemetry = reviewPromptTelemetryForTest(
    item({ title: "Codex parity guard" }),
    context,
    git,
    "keep extra instructions visible",
  );
  // staticPromptChars must equal the Codex template length exactly.
  assert.equal(telemetry.staticPromptChars, reviewPromptTemplate().length);
  assert.equal(telemetry.additionalPromptChars, "keep extra instructions visible".length);
  assert.equal(telemetry.contextChars, JSON.stringify(context, null, 2).length);
});

test("Codex prompt staticPromptChars stays byte-identical when slice 5 evidence fields are present", () => {
  // Slice 5 regression guard: the new optional ItemContext fields
  // (sourceExcerpts, historySnippets, releaseProvenance, relatedItemBodies)
  // land inside the JSON context block. They must enlarge contextChars
  // but must not move staticPromptChars or any other prompt-template byte.
  const baseContext = {
    issue: { number: 4242, title: "Slice 5 evidence parity" },
    comments: [],
    timeline: [],
    counts: { comments: 0, timeline: 0 },
  };
  const withEvidence = {
    ...baseContext,
    sourceExcerpts: [
      {
        path: "src/foo.ts",
        sha: "deadbeef",
        startLine: 30,
        endLine: 60,
        body: "line 30\nline 31\n...\nline 60",
      },
    ],
    historySnippets: [
      {
        path: "src/foo.ts",
        commits: [{ sha: "abc1234", date: "2026-01-01", author: "Alice", subject: "fix: foo" }],
      },
    ],
    releaseProvenance: {
      tagName: "v1.2.3",
      sha: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      publishedAt: "2026-04-01T00:00:00Z",
    },
    relatedItemBodies: [
      {
        number: 99,
        kind: "issue",
        title: "Linked",
        url: "https://example.test/99",
        bodyExcerpt: "prior discussion summary",
      },
    ],
  };
  const base = reviewPromptTelemetryForTest(
    item({ title: "Slice 5 evidence parity" }),
    baseContext,
    git,
  );
  const enriched = reviewPromptTelemetryForTest(
    item({ title: "Slice 5 evidence parity" }),
    withEvidence,
    git,
  );
  assert.equal(enriched.staticPromptChars, base.staticPromptChars);
  assert.equal(enriched.schemaChars, base.schemaChars);
  assert.equal(enriched.additionalPromptChars, base.additionalPromptChars);
  assert.ok(
    enriched.contextChars > base.contextChars,
    "evidence fields must enlarge the JSON context block",
  );
  assert.equal(enriched.contextChars, JSON.stringify(withEvidence, null, 2).length);
});

test("itemSnapshotHash strips slice 5 evidence so review-path and apply-path hashes match", () => {
  // The review path populates new evidence fields; the apply-decisions
  // path calls collectItemContext bare. If snapshot hashing included the
  // evidence fields the two paths would never agree and
  // skipped_changed_since_review would mis-fire.
  const baseContext = {
    issue: { number: 7, title: "Snapshot stability" },
    comments: [],
    timeline: [],
    counts: { comments: 0, timeline: 0 },
  };
  const enriched = {
    ...baseContext,
    sourceExcerpts: [
      { path: "src/foo.ts", sha: "deadbeef", startLine: 1, endLine: 3, body: "line" },
    ],
    releaseProvenance: { tagName: "v1.0", sha: "abc", publishedAt: null },
  };
  const sample = item({ number: 7, title: "Snapshot stability" });
  assert.equal(
    itemSnapshotHashForTest(sample, baseContext),
    itemSnapshotHashForTest(sample, enriched),
  );
});

test("Claude review prompt assembles a golden snapshot from a synthetic context", () => {
  // Golden snapshot: locks the rendered Claude prompt for a fixed item +
  // context-with-evidence pair. If the template or builder shifts bytes,
  // regenerate the fixture deliberately by re-running with UPDATE_SNAPSHOTS=1.
  const fixture = JSON.parse(readFileSync("test/fixtures/claude-prompt-snapshot.json", "utf8"));
  const text = buildClaudeReviewPromptForTest(fixture.item, fixture.context, fixture.git);
  const fixturePath = "test/fixtures/claude-prompt-snapshot.md";
  if (process.env.UPDATE_SNAPSHOTS === "1") {
    writeFileSync(fixturePath, text, "utf8");
  }
  assert.equal(text, readFileSync(fixturePath, "utf8"));
  // Negative-content guard: the snapshot must never include Codex's runtime
  // sandbox/tool-loop instructions. Slice 4 stripped them from the template;
  // slice 5 verifies they never sneak back in via the assembled prompt.
  for (const forbidden of [
    "## Runtime Capabilities",
    "available network",
    "scratch directory",
    "gh issue view",
    "git log",
    "git blame",
  ]) {
    assert.ok(
      !text.toLowerCase().includes(forbidden.toLowerCase()),
      `Claude prompt snapshot must not contain ${JSON.stringify(forbidden)}`,
    );
  }
  // Positive-content guard: the new evidence fields must be visible in the
  // assembled JSON context block.
  assert.ok(text.includes("sourceExcerpts"), "snapshot missing sourceExcerpts in context JSON");
  assert.ok(text.includes("historySnippets"), "snapshot missing historySnippets");
  assert.ok(text.includes("releaseProvenance"), "snapshot missing releaseProvenance");
  assert.ok(text.includes("relatedItemBodies"), "snapshot missing relatedItemBodies");
});

test("main CLI args ignore package-manager double dash separators", () => {
  assert.deepEqual(parseClawsweeperArgs(["apply-decisions", "--", "--dry-run"]), {
    _: ["apply-decisions"],
    dry_run: true,
  });
  assert.deepEqual(parseClawsweeperArgs(["apply-decisions", "--limit", "1", "--", "--dry-run"]), {
    _: ["apply-decisions"],
    limit: "1",
    dry_run: true,
  });
});

const git = {
  mainSha: "abcdef1234567890",
  latestRelease: null,
};

function reportFrontMatter(overrides = {}) {
  const values = {
    repository: "openclaw/openclaw",
    type: "issue",
    decision: "keep_open",
    close_reason: "none",
    confidence: "high",
    action_taken: "kept_open",
    ...overrides,
  };
  return `---
${Object.entries(values)
  .map(([key, value]) => `${key}: ${value}`)
  .join("\n")}
---
`;
}

function realBehaviorProofReportSection(overrides = {}) {
  const values = {
    status: "sufficient",
    evidenceKind: "terminal",
    needsContributorAction: false,
    summary:
      "The PR includes a terminal transcript from a real OpenClaw setup showing the fixed behavior after the patch.",
    ...overrides,
  };
  return `## Real Behavior Proof

Status: ${values.status}

Evidence kind: ${values.evidenceKind}

Needs contributor action: ${values.needsContributorAction}

Summary: ${values.summary}
`;
}

function auditRecord(number, overrides = {}) {
  return {
    repo: "openclaw/openclaw",
    number,
    location: "items",
    path: `items/${number}.md`,
    kind: "issue",
    title: `Item ${number}`,
    labels: [],
    decision: "keep_open",
    closeReason: "none",
    action: "kept_open",
    reviewStatus: "complete",
    currentState: undefined,
    ...overrides,
  };
}

test("review prompt telemetry records durable cost proxies", () => {
  const context = {
    issue: { number: 123, title: "Sample item" },
    comments: [{ author: "contributor", body: "This still reproduces." }],
    timeline: [],
    counts: { comments: 1, timeline: 0 },
  };

  const telemetry = reviewPromptTelemetryForTest(
    item({ title: "Telemetry regression" }),
    context,
    git,
    "keep extra instructions visible",
  );

  assert.ok(telemetry.staticPromptChars > 1000);
  assert.ok(telemetry.schemaChars > 1000);
  assert.ok(telemetry.contextChars >= JSON.stringify(context, null, 2).length);
  assert.ok(telemetry.promptChars > telemetry.staticPromptChars + telemetry.contextChars);
  assert.equal(telemetry.additionalPromptChars, "keep extra instructions visible".length);
});

test("protected labels are normalized and excluded from normal planning", () => {
  assert.deepEqual(protectedLabels(["Security", "bug", "maintainer", "SECURITY"]), [
    "security",
    "maintainer",
  ]);
  assert.equal(isProtectedItem(item({ labels: ["release-blocker"] })), true);
  assert.equal(shouldPlanItem(item({ labels: ["beta-blocker"] })), false);
  assert.equal(shouldPlanItem(item({ labels: ["bug"] })), true);
});

test("shouldPlanItem skips maintainer-authored items by default but honours per-target opt-in", async () => {
  const { repositoryProfileFor } = await import("../dist/repository-profiles.js");
  const defaultProfile = repositoryProfileFor("openclaw/openclaw");
  const ownerItem = item({ authorAssociation: "OWNER" });
  const memberItem = item({ authorAssociation: "MEMBER" });
  const collaboratorItem = item({ authorAssociation: "COLLABORATOR" });
  const contributorItem = item({ authorAssociation: "CONTRIBUTOR" });

  // Default profile (openclaw/openclaw) does not opt in — maintainer items are skipped.
  assert.equal(shouldPlanItem(ownerItem, defaultProfile), false);
  assert.equal(shouldPlanItem(memberItem, defaultProfile), false);
  assert.equal(shouldPlanItem(collaboratorItem, defaultProfile), false);
  assert.equal(shouldPlanItem(contributorItem, defaultProfile), true);

  // Per-target opt-in flag flips the gate just for that profile.
  const optInProfile = { ...defaultProfile, includeMaintainerAuthored: true };
  assert.equal(shouldPlanItem(ownerItem, optInProfile), true);
  assert.equal(shouldPlanItem(memberItem, optInProfile), true);
  assert.equal(shouldPlanItem(collaboratorItem, optInProfile), true);

  // Protected labels still win regardless of the opt-in flag.
  assert.equal(
    shouldPlanItem(item({ authorAssociation: "OWNER", labels: ["release-blocker"] }), optInProfile),
    false,
  );
});

test("CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED env var forces maintainer-item planning fleet-wide", async () => {
  const { repositoryProfileFor } = await import("../dist/repository-profiles.js");
  const profile = repositoryProfileFor("openclaw/openclaw"); // not opted-in by config
  const ownerItem = item({ authorAssociation: "OWNER" });

  const prev = process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED;
  try {
    delete process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED;
    assert.equal(shouldPlanItem(ownerItem, profile), false);

    for (const truthy of ["true", "1", "yes", "TRUE", "Yes"]) {
      process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED = truthy;
      assert.equal(
        shouldPlanItem(ownerItem, profile),
        true,
        `expected env=${truthy} to enable maintainer planning`,
      );
    }

    for (const falsy of ["", "false", "0", "no", "maybe"]) {
      process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED = falsy;
      assert.equal(
        shouldPlanItem(ownerItem, profile),
        false,
        `expected env=${JSON.stringify(falsy)} to keep default skip‐maintainer`,
      );
    }
  } finally {
    if (prev === undefined) {
      delete process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED;
    } else {
      process.env.CLAWSWEEPER_INCLUDE_MAINTAINER_AUTHORED = prev;
    }
  }
});

test("target-repositories.json opts Luke's personal repos into maintainer-authored review", async () => {
  const { repositoryProfileFor } = await import("../dist/repository-profiles.js");
  for (const repo of [
    "valkyriweb/openclaw-claude",
    "valkyriweb/clawsweeper",
    "valkyriweb/lue-kube",
    "leo-labs-ai/pi-mono",
    "valkyriweb/openclaw",
  ]) {
    const profile = repositoryProfileFor(repo);
    assert.equal(
      profile.includeMaintainerAuthored,
      true,
      `${repo} should opt into maintainer-authored planning`,
    );
  }
  for (const repo of [
    "openclaw/openclaw",
    "bermont-digital/sale-sight-plugin",
    "CLIP-SA/core-wholesale",
  ]) {
    const profile = repositoryProfileFor(repo);
    assert.notEqual(
      profile.includeMaintainerAuthored,
      true,
      `${repo} should NOT opt into maintainer-authored planning`,
    );
  }
});

test("parseGhJson adds gh command context to malformed JSON errors", () => {
  assert.throws(
    () => parseGhJson("{", ["api", "repos/openclaw/openclaw/issues"]),
    /Failed to parse JSON from gh api repos\/openclaw\/openclaw\/issues:/,
  );
});

test("parseGhJsonLines adds line number and command context to malformed JSONL errors", () => {
  assert.throws(
    () => parseGhJsonLines('{"ok":true}\nnot-json\n', ["issue", "list", "--json", "number"]),
    /Failed to parse JSON line 2 from gh issue list --json:/,
  );
});

test("commit review reports use one canonical path per commit", () => {
  const sha = "abcdef1234567890abcdef1234567890abcdef12";
  assert.equal(
    commitReportRelativePath("openclaw/openclaw", sha),
    "records/openclaw-openclaw/commits/abcdef1234567890abcdef1234567890abcdef12.md",
  );
});

test("commit review parses co-authored-by trailers", () => {
  assert.deepEqual(
    parseCoAuthors(`subject

Body text.

Co-authored-by: Alice Example <alice@example.com>
Co-authored-by: Bob Example <bob@example.com>
co-authored-by: Alice Example <alice@example.com>
`),
    ["Alice Example", "Bob Example"],
  );
});

test("commit report since parser accepts compact and natural windows", () => {
  const now = new Date("2026-04-29T12:00:00.000Z");
  assert.equal(parseCommitReportSince("6h", now).toISOString(), "2026-04-29T06:00:00.000Z");
  assert.equal(
    parseCommitReportSince("24 hours ago", now).toISOString(),
    "2026-04-28T12:00:00.000Z",
  );
  assert.equal(parseCommitReportSince("last 7d", now).toISOString(), "2026-04-22T12:00:00.000Z");
});

test("skipped non-code commit reports include commit timestamps for listing", () => {
  const report = skippedNonCodeReport({
    targetRepo: "openclaw/openclaw",
    sha: "abcdef1234567890abcdef1234567890abcdef12",
    metadata: {
      parents: ["0123456789abcdef0123456789abcdef01234567"],
      authorName: "Alice",
      authorEmail: "alice@example.com",
      committerName: "Bob",
      committerEmail: "bob@example.com",
      authoredAt: "2026-04-29T10:00:00Z",
      committedAt: "2026-04-29T10:05:00Z",
      coAuthors: [],
      githubAuthor: "alice",
      githubCommitter: "bob",
    },
    changedFiles: ["docs/usage.md"],
  });
  assert.match(report, /commit_authored_at: "2026-04-29T10:00:00Z"/);
  assert.match(report, /commit_committed_at: "2026-04-29T10:05:00Z"/);
});

test("commit review cheaply skips documentation-only paths", () => {
  assert.equal(isReviewableCommitPath("docs/usage.md"), false);
  assert.equal(isReviewableCommitPath("CHANGELOG.md"), false);
  assert.equal(isReviewableCommitPath("README.md"), false);
  assert.equal(isReviewableCommitPath("assets/logo.png"), false);
  assert.equal(isReviewableCommitPath("test/clawsweeper.test.ts"), true);
  assert.equal(isReviewableCommitPath("src/clawsweeper.ts"), true);
  assert.equal(isReviewableCommitPath(".github/workflows/sweep.yml"), true);
  assert.equal(isReviewableCommitPath("package.json"), true);
});

test("skipped non-code commit reports still publish green checks", () => {
  assert.equal(
    checkConclusionForFrontMatter({ result: "skipped_non_code", highest_severity: "none" }),
    "success",
  );
});

test("commit review check conclusions stay conservative", () => {
  assert.equal(
    checkConclusionForFrontMatter({ result: "nothing_found", highest_severity: "none" }),
    "success",
  );
  assert.equal(
    checkConclusionForFrontMatter({ result: "findings", highest_severity: "high" }),
    "failure",
  );
  assert.equal(
    checkConclusionForFrontMatter({ result: "findings", highest_severity: "medium" }),
    "neutral",
  );
  assert.equal(checkConclusionForFrontMatter({ result: "inconclusive" }), "neutral");
});

test("commit check report links follow the configured report base URL", () => {
  const reportRelativePath = "records/valkyriweb-clawrouter/commits/abc.md";
  assert.equal(
    commitReportUrl({
      reportRepo: "valkyriweb/clawsweeper-state",
      reportBaseUrl: "https://github.com/valkyriweb/clawsweeper-state/blob/state/",
      reportRelativePath,
    }),
    "https://github.com/valkyriweb/clawsweeper-state/blob/state/records/valkyriweb-clawrouter/commits/abc.md",
  );
  assert.equal(
    commitReportUrl({ reportRepo: "openclaw/clawsweeper", reportRelativePath }),
    "https://github.com/openclaw/clawsweeper/blob/main/records/valkyriweb-clawrouter/commits/abc.md",
  );
});

test("protected labels block close proposals even for otherwise valid decisions", () => {
  const validation = validateCloseDecision(item({ labels: ["security"] }), closeDecision());
  assert.equal(validation.ok, false);
  assert.equal(validation.actionTaken, "skipped_protected_label");

  const action = reviewActionForDecision({
    item: item({ labels: ["security"] }),
    decision: closeDecision(),
    git,
  });
  assert.equal(action.actionTaken, "skipped_protected_label");
  assert.equal(action.closeComment, "");
});

test("review actions only propose valid closes and never apply directly", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision(),
    git,
    runtime: { model: "gpt-6.2-sol", reasoningEffort: "high" },
  });
  assert.equal(action.actionTaken, "proposed_close");
  assert.match(action.closeComment, /Thanks for the context here/);
  assert.match(action.closeComment, /shell check/);
  assert.match(action.closeComment, /already implemented/);
  assert.match(action.closeComment, /<details>\n<summary>Review details<\/summary>/);
  assert.match(
    action.closeComment,
    /Do we have a high-confidence way to reproduce the issue\?\n\nYes\. Current main can be checked/,
  );
  assert.match(
    action.closeComment,
    /Is this the best way to solve the issue\?\n\nYes\. Keeping the implementation as-is/,
  );
  assert.ok(
    action.closeComment.indexOf("Is this the best way to solve the issue?") <
      action.closeComment.indexOf("What I checked:"),
  );
  assert.match(action.closeComment, /Likely related people:/);
  assert.match(action.closeComment, /@alice/);
  assert.match(action.closeComment, /@bob/);
  assert.doesNotMatch(action.closeComment, /role: recent maintainer/);
  assert.match(action.closeComment, /role: recent area contributor/);
  assert.match(action.closeComment, /Codex review notes: model gpt-6\.2-sol, reasoning high;/);
});

test("review actions render deterministic close comments when model close comment is empty", () => {
  const decision = closeDecision({ closeComment: "" });
  const action = reviewActionForDecision({
    item: item(),
    decision,
    git,
    runtime: { model: "gpt-6.2-sol", reasoningEffort: "high" },
  });

  assert.equal(action.actionTaken, "proposed_close");
  assert.match(action.closeComment, /Thanks for the context here/);
  assert.match(action.closeComment, /already implemented/);

  const applyValidation = validateCloseDecision(item(), decision);
  assert.equal(applyValidation.ok, false);
  assert.equal(applyValidation.reason, "missing close comment");
});

test("close comments reference high-confidence merged fixing PRs", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision({
      fixedPullRequest: {
        repo: "openclaw/openclaw",
        number: 456,
        url: "https://github.com/openclaw/openclaw/pull/456",
        title: "fix: wire the shell check",
        mergedAt: "2026-04-28T12:00:00Z",
        sha: "fedcba9876543210",
        confidence: "high",
        source: "GitHub closing PR reference",
      },
    }),
    git,
    runtime: { model: "gpt-6.2-sol", reasoningEffort: "high" },
  });

  assert.equal(action.actionTaken, "proposed_close");
  assert.match(
    action.closeComment,
    /merged PR that appears to have closed this: \[#456: fix: wire the shell check\]\(https:\/\/github\.com\/openclaw\/openclaw\/pull\/456\)/,
  );
  assert.match(
    action.closeComment,
    /fix evidence: merged PR \[#456\]\(https:\/\/github\.com\/openclaw\/openclaw\/pull\/456\), commit/,
  );
});

test("commit PR lookup selects the newest merged pull request", () => {
  const fixedPullRequest = fixedPullRequestFromCommitPullsForTest([
    {
      number: 455,
      html_url: "https://github.com/openclaw/openclaw/pull/455",
      title: "fix: older candidate",
      merged: true,
      merged_at: "2026-04-27T12:00:00Z",
      merge_commit_sha: "1111111111111111",
    },
    {
      number: 456,
      html_url: "https://github.com/openclaw/openclaw/pull/456",
      title: "fix: wire the shell check",
      merged_at: "2026-04-28T12:00:00Z",
      merge_commit_sha: "fedcba9876543210",
    },
    {
      number: 457,
      html_url: "https://github.com/openclaw/openclaw/pull/457",
      title: "open follow-up",
      merged: false,
    },
  ]);

  assert.deepEqual(fixedPullRequest, {
    repo: "openclaw/openclaw",
    number: 456,
    url: "https://github.com/openclaw/openclaw/pull/456",
    title: "fix: wire the shell check",
    mergedAt: "2026-04-28T12:00:00Z",
    sha: "fedcba9876543210",
    confidence: "high",
    source: "GitHub commit PR lookup",
  });
});

test("report-rendered close comments keep merged fixing PR provenance", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "issue",
      number: "123",
      title: JSON.stringify("Sample item"),
      decision: "close",
      close_reason: "implemented_on_main",
      action_taken: "proposed_close",
      fixed_pr_url: "https://github.com/openclaw/openclaw/pull/456",
      fixed_pr_number: "456",
      fixed_pr_title: JSON.stringify("fix: wire the shell check"),
      fixed_pr_merged_at: "2026-04-28T12:00:00Z",
      fixed_pr_sha: "fedcba9876543210",
      fixed_pr_confidence: "high",
      fixed_pr_source: JSON.stringify("GitHub closing PR reference"),
      fixed_sha: "abcdef1234567890",
      fixed_at: "2026-04-28T12:00:00Z",
      main_sha: "abcdef1234567890",
      review_model: "gpt-6.2-sol",
      review_reasoning_effort: "high",
    })}

## Summary

Current main already implements this.

## Best Possible Solution

Keep the implementation as-is.

## Reproduction Assessment

Yes. Current main can be checked by inspecting source and history.

## Solution Assessment

Yes. Keeping the implementation as-is is the narrowest maintainable outcome.

## Evidence

- **implementation:** The feature is present in source.
  - file: [src/example.ts:12](https://github.com/openclaw/openclaw/blob/abcdef1234567890/src/example.ts#L12)
  - sha: [abcdef1234567890](https://github.com/openclaw/openclaw/commit/abcdef1234567890)

## Likely Owners

- **@alice:** introduced behavior
  - reason: git blame points at the fix.
  - confidence: high
  - commits: abcdef1234567890
  - files: src/example.ts
`,
    "implemented_on_main",
  );

  assert.match(
    comment,
    /merged PR that appears to have closed this: \[#456: fix: wire the shell check\]\(https:\/\/github\.com\/openclaw\/openclaw\/pull\/456\)/,
  );
  assert.match(comment, /fix evidence: merged PR \[#456\]/);
});

test("close comments suppress duplicate best solution text", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision({
      summary: "Keep the implementation as-is.",
      bestSolution: "Keep the implementation as-is.",
    }),
    git,
  });

  assert.equal(action.actionTaken, "proposed_close");
  assert.doesNotMatch(action.closeComment, /Best possible solution:/);
});

test("likely owner commit links ignore non-sha values", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision({
      likelyOwners: [
        {
          person: "@alice",
          role: "feature contributor",
          reason: "The changelog credits a pull request for this feature surface.",
          commits: ["https://github.com/openclaw/openclaw/pull/76079", " abcdef1234567890 "],
          files: ["CHANGELOG.md"],
          confidence: "medium",
        },
      ],
    }),
    git,
  });

  assert.equal(action.actionTaken, "proposed_close");
  assert.doesNotMatch(action.closeComment, /\/commit\/https:/);
  assert.match(
    action.closeComment,
    /\[abcdef123456\]\(https:\/\/github\.com\/openclaw\/openclaw\/commit\/abcdef1234567890\)/,
  );
});

test("skill-only OpenClaw PRs can close through ClawHub with upload guidance", () => {
  const decision = closeDecision({
    closeReason: "clawhub",
    summary:
      "The branch adds an optional bundled skill and does not change required core behavior.",
    changeSummary: "Adds bundled Higgsfield skill files under skills/higgsfield.",
    bestSolution:
      "Publish the skill through ClawHub so it stays installable outside OpenClaw core.",
    itemCategory: "skill",
    reproductionStatus: "not_applicable",
    reproductionConfidence: "high",
    securityReview: {
      status: "cleared",
      summary:
        "The PR is a skill-only content addition and should move to the community skill path.",
      concerns: [],
    },
    realBehaviorProof: {
      status: "not_applicable",
      summary: "Real behavior proof is not needed for a scope-fit close.",
      evidenceKind: "not_applicable",
      needsContributorAction: false,
    },
  });
  const pr = item({
    kind: "pull_request",
    url: "https://github.com/openclaw/openclaw/pull/78018",
  });

  assert.equal(validateCloseDecision(pr, decision).ok, true);

  const action = reviewActionForDecision({
    item: pr,
    decision,
    git,
  });

  assert.equal(action.actionTaken, "proposed_close");
  assert.match(action.closeComment, /ClawHub\.com/);
  assert.match(action.closeComment, /upload or publish/i);
  assert.match(action.closeComment, /installable community skill/);
});

test("review-only targets preserve close proposals but reject automated close decisions", () => {
  const decision = validateCloseDecision(
    item({
      repo: "bermont-digital/sale-sight-plugin",
      kind: "issue",
      url: "https://github.com/bermont-digital/sale-sight-plugin/issues/123",
    }),
    closeDecision(),
  );
  assert.equal(decision.ok, false);
  assert.match(decision.reason, /not allowed for bermont-digital\/sale-sight-plugin/);
});

test("private target policy allows full auto-close on configured reasons", () => {
  const implementedPr = validateCloseDecision(
    item({
      repo: "CLIP-SA/core-wholesale",
      kind: "pull_request",
      url: "https://github.com/CLIP-SA/core-wholesale/pull/123",
    }),
    closeDecision(),
  );
  assert.equal(implementedPr.ok, true);

  const implementedIssue = validateCloseDecision(
    item({
      repo: "CLIP-SA/core-wholesale",
      kind: "issue",
      url: "https://github.com/CLIP-SA/core-wholesale/issues/123",
    }),
    closeDecision(),
  );
  assert.equal(implementedIssue.ok, true);
});

test("unsupported OpenClaw satellite repos are not active triage targets", () => {
  assert.throws(
    () =>
      validateCloseDecision(
        item({
          repo: "openclaw/clawsweeper",
          kind: "pull_request",
          url: "https://github.com/openclaw/clawsweeper/pull/17",
        }),
        closeDecision(),
      ),
    /Unsupported target repo: openclaw\/clawsweeper/,
  );
});

test("review policy changes force fresh complete reports back into planning", () => {
  const reviewedAt = new Date().toISOString();
  const review = {
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt: "2026-01-01T00:00:00Z",
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "old-policy",
  };
  const now = Date.parse(reviewedAt) + 60_000;

  assert.equal(shouldReviewItem(item(), review, now, "new-policy"), true);
  assert.equal(shouldReviewItem(item(), review, now, "old-policy"), false);
});

test("main branch changes force stale repair candidates back into planning", () => {
  const reviewedAt = "2026-04-30T12:00:00Z";
  const now = Date.parse("2026-04-30T12:05:00Z");
  const review = {
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt: "2026-04-30T11:00:00Z",
    decision: "keep_open",
    workCandidate: "queue_fix_pr",
    mainSha: "old-main",
    reviewStatus: "complete",
    reviewPolicy: "current",
  };

  assert.equal(shouldReviewItem(item(), review, now, "current", "old-main"), false);
  assert.equal(shouldReviewItem(item(), review, now, "current", "new-main"), true);
});

test("reviews are activity-driven: cold items stay cold regardless of age", () => {
  const now = Date.parse("2026-04-26T12:00:00Z");
  const review = (reviewedAt, itemUpdatedAt) => ({
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt,
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "current",
  });

  // Hot issue, reviewed 2h ago, no activity — skip.
  assert.equal(
    shouldReviewItem(
      item({ createdAt: "2026-04-24T00:00:00Z", updatedAt: "2026-04-24T00:00:00Z" }),
      review("2026-04-26T10:00:00Z", "2026-04-24T00:00:00Z"),
      now,
      "current",
    ),
    false,
  );

  // Hot issue, reviewed 26h ago, still no activity — skip (old contract said true).
  assert.equal(
    shouldReviewItem(
      item({ createdAt: "2026-04-24T00:00:00Z", updatedAt: "2026-04-24T00:00:00Z" }),
      review("2026-04-25T10:00:00Z", "2026-04-24T00:00:00Z"),
      now,
      "current",
    ),
    false,
  );

  // Hot issue with fresh GitHub activity since last review — re-review.
  assert.equal(
    shouldReviewItem(
      item({ createdAt: "2026-04-24T00:00:00Z", updatedAt: "2026-04-26T11:10:00Z" }),
      review("2026-04-26T10:00:00Z", "2026-04-24T00:00:00Z"),
      now,
      "current",
    ),
    true,
  );

  // Old quiet issue, reviewed 2d ago — skip.
  assert.equal(
    shouldReviewItem(
      item({ createdAt: "2026-03-01T00:00:00Z", updatedAt: "2026-03-01T00:00:00Z" }),
      review("2026-04-24T12:00:00Z", "2026-03-01T00:00:00Z"),
      now,
      "current",
    ),
    false,
  );

  // PR, no activity, reviewed >1d ago — skip (old contract said true on PR daily cadence).
  assert.equal(
    shouldReviewItem(
      item({
        kind: "pull_request",
        createdAt: "2026-03-01T00:00:00Z",
        updatedAt: "2026-03-01T00:00:00Z",
      }),
      review("2026-04-25T10:00:00Z", "2026-03-01T00:00:00Z"),
      now,
      "current",
    ),
    false,
  );
});

test("CLAWSWEEPER_MAX_REVIEW_STALENESS forces periodic re-review on quiet items", () => {
  const now = Date.parse("2026-04-26T12:00:00Z");
  const review = (reviewedAt, itemUpdatedAt) => ({
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt,
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "current",
  });
  const quietIssue = item({
    createdAt: "2026-04-24T00:00:00Z",
    updatedAt: "2026-04-24T00:00:00Z",
  });

  const prev = process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS;
  try {
    // never (default) — cold item stays cold.
    process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS = "never";
    assert.equal(
      shouldReviewItem(
        quietIssue,
        review("2026-04-19T11:00:00Z", "2026-04-24T00:00:00Z"), // 7d+ stale
        now,
        "current",
      ),
      false,
    );

    // daily — same item now exceeds 24h staleness floor, re-review.
    process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS = "daily";
    assert.equal(
      shouldReviewItem(
        quietIssue,
        review("2026-04-25T10:00:00Z", "2026-04-24T00:00:00Z"), // 26h stale
        now,
        "current",
      ),
      true,
    );

    // weekly — 26h stale item still skipped under weekly floor.
    process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS = "weekly";
    assert.equal(
      shouldReviewItem(
        quietIssue,
        review("2026-04-25T10:00:00Z", "2026-04-24T00:00:00Z"),
        now,
        "current",
      ),
      false,
    );

    // weekly — 8d stale item now exceeds the floor, re-review.
    assert.equal(
      shouldReviewItem(
        quietIssue,
        review("2026-04-18T10:00:00Z", "2026-04-24T00:00:00Z"),
        now,
        "current",
      ),
      true,
    );

    // Unknown value falls back to never (safe default, never amplifies spend).
    process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS = "every-hour-please";
    assert.equal(
      shouldReviewItem(
        quietIssue,
        review("2026-04-19T11:00:00Z", "2026-04-24T00:00:00Z"),
        now,
        "current",
      ),
      false,
    );
  } finally {
    if (prev === undefined) {
      delete process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS;
    } else {
      process.env.CLAWSWEEPER_MAX_REVIEW_STALENESS = prev;
    }
  }
});

test("apply guard tolerates GitHub issue updated_at skew for ClawSweeper review comments", () => {
  assert.equal(isReviewCommentOnlyUpdate("2026-05-17T09:08:39Z", "2026-05-17T09:08:38Z"), true);
  assert.equal(isReviewCommentOnlyUpdate("2026-05-17T09:08:39Z", "2026-05-17T09:07:30Z"), false);
});

test("scheduler ignores ClawSweeper-owned updated_at churn after review", () => {
  const reviewedAt = "2026-04-30T12:52:57Z";
  const review = {
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt: "2026-04-30T11:17:05Z",
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "current",
  };
  const now = Date.parse("2026-04-30T14:10:00Z");

  assert.equal(
    shouldReviewItem(
      item({
        createdAt: "2026-03-01T11:12:04Z",
        updatedAt: "2026-04-30T12:52:56Z",
      }),
      review,
      now,
      "current",
    ),
    false,
  );
  assert.equal(
    shouldReviewItem(
      item({
        createdAt: "2026-03-01T11:12:04Z",
        updatedAt: "2026-04-30T13:05:00Z",
      }),
      { ...review, reviewCommentSyncedAt: "2026-04-30T13:04:59Z" },
      now,
      "current",
    ),
    true,
  );
  assert.equal(
    shouldReviewItem(
      item({
        createdAt: "2026-03-01T11:12:04Z",
        updatedAt: "2026-04-30T13:04:58Z",
      }),
      { ...review, reviewCommentSyncedAt: "2026-04-30T13:04:59Z" },
      now,
      "current",
    ),
    false,
  );
});

test("hot new item priority is protected from older activity churn", () => {
  const now = Date.parse("2026-04-30T12:00:00Z");
  const review = (reviewedAt, itemUpdatedAt) => ({
    path: "items/123.md",
    markdown: "",
    reviewedAt,
    itemUpdatedAt,
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "current",
  });

  const hotIssue = item({
    createdAt: "2026-04-28T13:38:22Z",
    updatedAt: "2026-04-29T05:46:35Z",
  });
  const olderActiveIssue = item({
    createdAt: "2026-03-01T00:00:00Z",
    updatedAt: "2026-04-30T11:00:00Z",
  });

  assert.equal(
    reviewPriority(
      hotIssue,
      review("2026-04-29T07:24:53Z", "2026-04-29T05:46:35Z"),
      now,
      "current",
    ) <
      reviewPriority(
        olderActiveIssue,
        review("2026-04-30T10:00:00Z", "2026-04-29T00:00:00Z"),
        now,
        "current",
      ),
    true,
  );
});

test("hot issue priority is protected from hot PR backlog", () => {
  const now = Date.parse("2026-04-30T12:00:00Z");
  const review = {
    path: "items/123.md",
    markdown: "",
    reviewedAt: "2026-04-29T07:24:53Z",
    itemUpdatedAt: "2026-04-29T05:46:35Z",
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy: "current",
  };

  assert.equal(
    reviewPriority(
      item({
        kind: "issue",
        createdAt: "2026-04-28T13:38:22Z",
        updatedAt: "2026-04-29T05:46:35Z",
      }),
      review,
      now,
      "current",
    ) <
      reviewPriority(
        item({
          kind: "pull_request",
          createdAt: "2026-04-28T13:38:22Z",
          updatedAt: "2026-04-29T05:46:35Z",
        }),
        review,
        now,
        "current",
      ),
    true,
  );
});

test("hot issue priority is protected from policy mismatch backlog", () => {
  const now = Date.parse("2026-04-30T12:00:00Z");
  const review = (reviewPolicy) => ({
    path: "items/123.md",
    markdown: "",
    reviewedAt: "2026-04-29T07:24:53Z",
    itemUpdatedAt: "2026-04-29T05:46:35Z",
    decision: "keep_open",
    reviewStatus: "complete",
    reviewPolicy,
  });

  assert.equal(
    reviewPriority(
      item({
        kind: "issue",
        createdAt: "2026-04-28T13:38:22Z",
        updatedAt: "2026-04-29T05:46:35Z",
      }),
      review("old-policy"),
      now,
      "current",
    ) <
      reviewPriority(
        item({
          kind: "issue",
          createdAt: "2026-03-01T00:00:00Z",
          updatedAt: "2026-03-01T00:00:00Z",
        }),
        review("old-policy"),
        now,
        "current",
      ),
    true,
  );
});

test("normal scheduler reserves throughput for PR and older buckets", () => {
  const due = [];
  for (let number = 1; number <= 12; number += 1) {
    due.push({
      item: item({ number, kind: "issue", createdAt: "2026-04-30T00:00:00Z" }),
      bucket: "hot_issue",
      priority: 0,
      nextDueAt: number,
    });
  }
  due.push(
    {
      item: item({
        number: 101,
        kind: "pull_request",
        createdAt: "2026-04-30T00:00:00Z",
      }),
      bucket: "hot_pull_request",
      priority: 1,
      nextDueAt: 1,
    },
    {
      item: item({
        number: 201,
        kind: "pull_request",
        createdAt: "2026-03-01T00:00:00Z",
      }),
      bucket: "daily_pull_request",
      priority: 3,
      nextDueAt: 1,
    },
    {
      item: item({ number: 301, kind: "issue", createdAt: "2026-03-01T00:00:00Z" }),
      bucket: "weekly_issue",
      priority: 6,
      nextDueAt: 1,
    },
  );

  assert.deepEqual(selectDueCandidateNumbersForTest(due, 8), [1, 2, 3, 4, 101, 201, 301, 5]);
});

test("normal scheduler can fill active floor from stale current reviews", () => {
  const selected = [
    {
      item: item({ number: 1, kind: "issue", createdAt: "2026-04-30T00:00:00Z" }),
      bucket: "hot_issue",
      priority: 0,
      nextDueAt: 1,
    },
  ];
  const backfill = [
    {
      item: item({ number: 10, kind: "pull_request", createdAt: "2026-03-01T00:00:00Z" }),
      bucket: "daily_pull_request",
      priority: 3,
      reviewedAt: 100,
      nextDueAt: 1000,
    },
    {
      item: item({ number: 11, kind: "issue", createdAt: "2026-03-01T00:00:00Z" }),
      bucket: "weekly_issue",
      priority: 6,
      reviewedAt: 50,
      nextDueAt: 2000,
    },
    {
      item: item({ number: 1, kind: "issue", createdAt: "2026-04-30T00:00:00Z" }),
      bucket: "hot_issue",
      priority: 0,
      reviewedAt: 25,
      nextDueAt: 3000,
    },
  ];

  assert.deepEqual(
    appendFloorBackfillCandidateNumbersForTest(selected, backfill, 3, 10),
    [1, 10, 11],
  );
  assert.deepEqual(appendFloorBackfillCandidateNumbersForTest(selected, backfill, 3, 2), [1, 10]);
});

test("normal scheduler can stop scanning once planned capacity is saturated", () => {
  assert.equal(shouldStopSaturatedPlanScan({ dueCount: 99, capacity: 100 }), false);
  assert.equal(shouldStopSaturatedPlanScan({ dueCount: 100, capacity: 100 }), true);
  assert.equal(shouldStopSaturatedPlanScan({ dueCount: 150, capacity: 100 }), true);
  assert.equal(shouldStopSaturatedPlanScan({ dueCount: 1, capacity: 0 }), false);
});

test("hot intake recency prefers newly updated or created issues", () => {
  assert.equal(
    hotIntakeRecencyMs(
      item({
        createdAt: "2026-04-29T21:28:12Z",
        updatedAt: "2026-04-29T21:28:12Z",
      }),
    ) >
      hotIntakeRecencyMs(
        item({
          createdAt: "2026-04-27T02:40:44Z",
          updatedAt: "2026-04-27T02:40:44Z",
        }),
      ),
    true,
  );
  assert.equal(
    hotIntakeRecencyMs(
      item({
        createdAt: "2026-04-27T02:40:44Z",
        updatedAt: "2026-04-29T22:30:00Z",
      }),
    ),
    Date.parse("2026-04-29T22:30:00Z"),
  );
});

test("invalid close semantics are rejected", () => {
  const mediumClose = reviewActionForDecision({
    item: item(),
    decision: closeDecision({ confidence: "medium" }),
    git,
  });
  assert.equal(mediumClose.actionTaken, "skipped_invalid_decision");

  const stalePr = validateCloseDecision(
    item({ kind: "pull_request" }),
    closeDecision({ closeReason: "stale_insufficient_info" }),
  );
  assert.equal(stalePr.ok, false);
  assert.equal(stalePr.actionTaken, "skipped_invalid_decision");

  const mostlyImplementedIssue = validateCloseDecision(
    item({ kind: "issue" }),
    closeDecision({ closeReason: "mostly_implemented_on_main" }),
  );
  assert.equal(mostlyImplementedIssue.ok, false);
  assert.equal(mostlyImplementedIssue.actionTaken, "skipped_invalid_decision");
  assert.equal(
    mostlyImplementedIssue.reason,
    "mostly_implemented_on_main is allowed only for pull requests",
  );

  const missingEvidence = validateCloseDecision(item(), closeDecision({ evidence: [] }));
  assert.equal(missingEvidence.ok, false);
  assert.equal(missingEvidence.actionTaken, "skipped_invalid_decision");

  const missingSource = validateCloseDecision(
    item(),
    closeDecision({
      evidence: [
        {
          label: "claim",
          detail: "Looks implemented.",
          file: null,
          line: null,
          command: "rg feature",
          sha: null,
        },
      ],
    }),
  );
  assert.equal(missingSource.ok, false);
  assert.equal(missingSource.actionTaken, "skipped_invalid_decision");
});

test("implemented-on-main closes require fix provenance", () => {
  const missingFixedSha = validateCloseDecision(
    item(),
    closeDecision({
      fixedSha: null,
    }),
  );
  assert.equal(missingFixedSha.ok, false);
  assert.equal(missingFixedSha.reason, "implemented_on_main requires fixedSha");

  const invalidFixedAt = validateCloseDecision(
    item(),
    closeDecision({
      fixedAt: "recently",
    }),
  );
  assert.equal(invalidFixedAt.ok, false);
  assert.equal(invalidFixedAt.reason, "implemented_on_main fixedAt must be an ISO timestamp");

  const dateOnlyFixedAt = validateCloseDecision(
    item(),
    closeDecision({
      fixedAt: "2026-04-28",
    }),
  );
  assert.equal(dateOnlyFixedAt.ok, false);
  assert.equal(dateOnlyFixedAt.reason, "implemented_on_main fixedAt must be an ISO timestamp");

  const missingReleaseOrTimestamp = validateCloseDecision(
    item(),
    closeDecision({
      fixedRelease: null,
      fixedAt: null,
    }),
  );
  assert.equal(missingReleaseOrTimestamp.ok, false);
  assert.equal(
    missingReleaseOrTimestamp.reason,
    "implemented_on_main requires fixedRelease or fixedAt",
  );

  const missingProvenanceEvidence = validateCloseDecision(
    item(),
    closeDecision({
      evidence: [
        {
          label: "implementation",
          detail: "The feature is present in source.",
          file: "src/example.ts",
          line: 12,
          command: null,
          sha: "abcdef1234567890",
        },
      ],
    }),
  );
  assert.equal(missingProvenanceEvidence.ok, false);
  assert.equal(
    missingProvenanceEvidence.reason,
    "implemented_on_main requires git history provenance evidence",
  );

  const missingReleaseStateEvidence = validateCloseDecision(
    item(),
    closeDecision({
      evidence: [
        {
          label: "implementation",
          detail: "The feature is present in source.",
          file: "src/example.ts",
          line: 12,
          command: null,
          sha: "abcdef1234567890",
        },
        {
          label: "git history provenance",
          detail: "git blame traced this line to the fixed commit.",
          file: "src/example.ts",
          line: 12,
          command: "git blame -L 12,12 -- src/example.ts",
          sha: "abcdef1234567890",
        },
      ],
    }),
  );
  assert.equal(missingReleaseStateEvidence.ok, false);
  assert.equal(
    missingReleaseStateEvidence.reason,
    "implemented_on_main requires release or main-only provenance evidence",
  );

  const blameAndMainTimestamp = validateCloseDecision(
    item(),
    closeDecision({
      fixedRelease: null,
      fixedAt: "2026-04-28T12:00:00Z",
      evidence: [
        {
          label: "implementation",
          detail: "The feature is present in source.",
          file: "src/example.ts",
          line: 12,
          command: null,
          sha: "abcdef1234567890",
        },
        {
          label: "git history provenance",
          detail: "git blame traced this line to the fixed commit.",
          file: "src/example.ts",
          line: 12,
          command: "git blame -L 12,12 -- src/example.ts",
          sha: "abcdef1234567890",
        },
        {
          label: "main-only release provenance",
          detail: "No shipped release tag contains the fix; current main includes it.",
          file: null,
          line: null,
          command: "git tag --contains abcdef1234567890",
          sha: "abcdef1234567890",
        },
      ],
    }),
  );
  assert.equal(blameAndMainTimestamp.ok, true);

  const mostlyImplementedPr = validateCloseDecision(
    item({ kind: "pull_request" }),
    closeDecision({
      closeReason: "mostly_implemented_on_main",
      summary: "Current main implements the useful part of this older PR.",
      closeComment:
        "Closing this older PR because current main already covers the useful change and the remaining branch diff is obsolete.",
    }),
  );
  assert.equal(mostlyImplementedPr.ok, true);
});

test("duplicate or superseded closes are allowed with evidence and comment", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision({
      closeReason: "duplicate_or_superseded",
      evidence: [
        {
          label: "canonical issue",
          detail: "Issue #456 tracks the same remaining work.",
          file: null,
          line: null,
          command: "provided GitHub related item context",
          sha: null,
        },
      ],
      closeComment:
        "Closing this as duplicate or superseded after Codex review.\n\n- Canonical issue: #456 tracks the same remaining work.",
    }),
    git,
  });
  assert.equal(action.actionTaken, "proposed_close");
  assert.match(action.closeComment, /duplicate or superseded/);
  assert.match(action.closeComment, /swept through the related work/);
});

test("apply close reason filters support exact fast-close lanes", () => {
  assert.equal(closeReasonsArg("all"), null);
  assert.deepEqual([...closeReasonsArg("implemented_on_main, duplicate_or_superseded")].sort(), [
    "duplicate_or_superseded",
    "implemented_on_main",
  ]);
  assert.throws(() => closeReasonsArg("stale"), /Invalid apply close reason: stale/);
});

test("stale and mostly-implemented closes require older items while implemented closes can be immediate", () => {
  const now = Date.parse("2026-04-28T12:00:00Z");
  const freshItem = item({ createdAt: "2026-04-28T11:59:00Z" });
  const oldItem = item({ createdAt: "2026-01-01T00:00:00Z" });

  assert.equal(
    closeReasonApplyAgeSkipReason(freshItem, "implemented_on_main", {
      minAgeMs: 0,
      minAgeDescription: "0 minutes",
      staleMinAgeDays: 60,
      now,
    }),
    null,
  );
  assert.equal(
    closeReasonApplyAgeSkipReason(freshItem, "duplicate_or_superseded", {
      minAgeMs: 5 * 60 * 1000,
      minAgeDescription: "5 minutes",
      staleMinAgeDays: 60,
      now,
    }),
    "created less than or equal to 5 minutes ago",
  );
  assert.equal(
    closeReasonApplyAgeSkipReason(freshItem, "stale_insufficient_info", {
      minAgeMs: 0,
      minAgeDescription: "0 minutes",
      staleMinAgeDays: 60,
      now,
    }),
    "stale_insufficient_info requires item older than 60 days",
  );
  assert.equal(
    closeReasonApplyAgeSkipReason(freshItem, "mostly_implemented_on_main", {
      minAgeMs: 0,
      minAgeDescription: "0 minutes",
      staleMinAgeDays: 60,
      now,
    }),
    "mostly_implemented_on_main requires item older than 60 days",
  );
  assert.equal(
    closeReasonApplyAgeSkipReason(oldItem, "mostly_implemented_on_main", {
      minAgeMs: 0,
      minAgeDescription: "0 minutes",
      staleMinAgeDays: 60,
      now,
    }),
    null,
  );
});

test("open PRs that close an issue block apply closes", () => {
  assert.equal(
    openClosingPullRequestApplyReason([
      { number: 69425, state: "open", title: "daemon: honor OPENCLAW_WRAPPER" },
    ]),
    "open PR #69425 (daemon: honor OPENCLAW_WRAPPER) is a closing reference",
  );
  assert.equal(
    openClosingPullRequestApplyReason([{ number: 69425, state: "closed", title: "done" }]),
    null,
  );
});

test("same-author open issue and PR pairs block one-sided apply closes", () => {
  assert.equal(
    sameAuthorCounterpartApplyReason(item({ number: 42, author: "alice" }), [
      {
        issue: {
          number: 43,
          title: "Fix the same bug",
          state: "open",
          author: "alice",
        },
        pullRequest: {
          number: 43,
          title: "Fix the same bug",
          state: "open",
          author: "alice",
        },
      },
    ]),
    "open PR #43 (Fix the same bug) by the same author is paired with this issue",
  );
  assert.equal(
    sameAuthorCounterpartApplyReason(item({ number: 42, kind: "pull_request", author: "alice" }), [
      {
        localReport: {
          number: 41,
          kind: "issue",
          title: "Fix the same bug",
          author: "Alice",
          location: "items",
        },
      },
    ]),
    "open issue #41 (Fix the same bug) by the same author is paired with this PR",
  );
  assert.equal(
    sameAuthorCounterpartApplyReason(item({ number: 42, author: "alice" }), [
      { issue: { number: 43, title: "Different author", state: "open", author: "bob" } },
    ]),
    null,
  );
});

test("not-actionable-in-repo closes are allowed with evidence and comment", () => {
  const action = reviewActionForDecision({
    item: item(),
    decision: closeDecision({
      closeReason: "not_actionable_in_repo",
      evidence: [
        {
          label: "external administration",
          detail: "The request is for GitHub project settings, not OpenClaw source code.",
          file: null,
          line: null,
          command: "provided GitHub issue context",
          sha: null,
        },
      ],
      closeComment:
        "Closing this as not actionable in this repository after Codex review.\n\n- External administration: GitHub project settings are outside OpenClaw source code.",
    }),
    git,
  });
  assert.equal(action.actionTaken, "proposed_close");
  assert.match(action.closeComment, /Thanks for writing this up/);
  assert.match(action.closeComment, /outside the OpenClaw source shell/);
});

test("close reason labels keep incoherent distinct from not actionable in repo", () => {
  const rows = formatRecentClosedRows([
    {
      repo: "openclaw/openclaw",
      number: 1,
      kind: "issue",
      title: "Unclear report",
      closeReason: "incoherent",
      appliedAt: "2026-04-26T20:00:00.000Z",
      reportPath: "records/openclaw-openclaw/closed/1.md",
    },
    {
      repo: "openclaw/openclaw",
      number: 2,
      kind: "issue",
      title: "Repository settings request",
      closeReason: "not_actionable_in_repo",
      appliedAt: "2026-04-26T20:01:00.000Z",
      reportPath: "records/openclaw-openclaw/closed/2.md",
    },
  ]);

  assert.match(rows, /too unclear to act on/);
  assert.match(rows, /not actionable in this repository/);
  assert.doesNotMatch(rows, /\|\s*not actionable\s*\|/);
});

test("public comments avoid self-referencing the current item number", () => {
  const comment = sanitizePublicSelfReferences(
    "Issue #69400 is tracked by PR #69425, which says Fixes #69400. Close #69400 later.",
    69400,
    "issue",
  );

  assert.equal(
    comment,
    "This issue is tracked by PR #69425, which says Fixes this issue. Close this issue later.",
  );
});

test("comment matcher recognizes old and new Codex review comments", () => {
  assert.equal(
    isCodexReviewCommentBody(
      "Closing this as implemented after Codex review.\n\nCodex Review notes: reviewed against abc.",
    ),
    true,
  );
  assert.equal(
    isCodexReviewCommentBody(
      "Codex automated review: keeping this open.\n\nBest possible solution:\n\nShip it.",
    ),
    true,
  );
  assert.equal(
    isCodexReviewCommentBody(
      "Codex review: keeping this open for maintainer follow-up; there is still a little grit to resolve.\n\nBest possible solution:\n\nShip it.",
    ),
    true,
  );
  assert.equal(
    isCodexReviewCommentBody(
      "Codex review: needs maintainer review before merge.\n\nMaintainer follow-up before merge:\n\nShip it.",
    ),
    true,
  );
  assert.equal(isCodexReviewCommentBody("Thanks for the report, I can reproduce this."), false);
});

test("review comment patching only targets ClawSweeper-owned comments", () => {
  assert.equal(canPatchReviewComment({ user: { login: "clawsweeper" } }), true);
  assert.equal(canPatchReviewComment({ user: { login: "clawsweeper[bot]" } }), true);
  assert.equal(canPatchReviewComment({ user: { login: "openclaw-clawsweeper[bot]" } }), true);
  assert.equal(canPatchReviewComment({ user: { login: "steipete" } }), false);
  assert.equal(canPatchReviewComment(undefined), false);
});

test("canPatchReviewComment recognizes fork App bot logins without env override (#68)", () => {
  const oldEnv = process.env.CLAWSWEEPER_COMMENT_AUTHOR_LOGIN;
  delete process.env.CLAWSWEEPER_COMMENT_AUTHOR_LOGIN;
  try {
    // Fork installs run as `{org}-clawsweeper[bot]`; the sticky-update path must
    // accept the fork's own bot without the operator setting
    // CLAWSWEEPER_COMMENT_AUTHOR_LOGIN (#68).
    assert.equal(canPatchReviewComment({ user: { login: "valkyriweb-clawsweeper[bot]" } }), true);
    assert.equal(canPatchReviewComment({ user: { login: "some-org-clawsweeper[bot]" } }), true);
    // Non-clawsweeper bots and look-alikes stay unpatchable.
    assert.equal(canPatchReviewComment({ user: { login: "dependabot[bot]" } }), false);
    assert.equal(canPatchReviewComment({ user: { login: "evilclawsweeper[bot]" } }), false);
    assert.equal(canPatchReviewComment({ user: { login: "valkyriweb-clawsweeper" } }), false);
  } finally {
    if (oldEnv === undefined) delete process.env.CLAWSWEEPER_COMMENT_AUTHOR_LOGIN;
    else process.env.CLAWSWEEPER_COMMENT_AUTHOR_LOGIN = oldEnv;
  }
});

const REVIEW_HISTORY_MARKER = "<!-- clawsweeper-review";
function botHistoryComment(body: string, createdAt: string) {
  return {
    user: { login: "valkyriweb-clawsweeper[bot]" },
    body: `${REVIEW_HISTORY_MARKER} verdict -->\n${body}`,
    created_at: createdAt,
  };
}
function humanHistoryComment(body: string, createdAt: string) {
  return { user: { login: "octocat" }, body, created_at: createdAt };
}

test("trimBotCommentHistory leaves a small, non-bot-dominated thread untouched (#14)", () => {
  const comments = [
    botHistoryComment("a".repeat(100), "2026-01-01T00:00:00Z"),
    humanHistoryComment("h".repeat(5000), "2026-01-02T00:00:00Z"),
    botHistoryComment("b".repeat(100), "2026-01-03T00:00:00Z"),
    humanHistoryComment("h".repeat(5000), "2026-01-04T00:00:00Z"),
    humanHistoryComment("h".repeat(5000), "2026-01-05T00:00:00Z"),
  ];
  const result = trimBotCommentHistory(comments);
  assert.equal(result.trimmed, false);
  assert.equal(result.droppedCount, 0);
  assert.equal(result.comments.length, comments.length);
  assert.equal(result.charsAfter, result.charsBefore);
});

test("trimBotCommentHistory drops all but the latest bot comment in a large mixed thread (#14)", () => {
  const human1 = humanHistoryComment("H".repeat(5000), "2026-01-02T00:00:00Z");
  const human2 = humanHistoryComment("U".repeat(5000), "2026-01-04T00:00:00Z");
  const latestBot = botHistoryComment("c".repeat(5000), "2026-01-05T00:00:00Z");
  const comments = [
    botHistoryComment("a".repeat(5000), "2026-01-01T00:00:00Z"),
    human1,
    botHistoryComment("b".repeat(5000), "2026-01-03T00:00:00Z"),
    human2,
    latestBot,
  ];
  const result = trimBotCommentHistory(comments);
  assert.equal(result.trimmed, true);
  assert.equal(result.droppedCount, 2);
  assert.equal(result.comments.length, 3);
  // Human comments kept verbatim and in place; latest bot retained, earlier bots dropped.
  assert.deepEqual(result.comments, [human1, human2, latestBot]);
  assert.ok(result.charsAfter < result.charsBefore);
  assert.ok(result.charsAfter > 0);
});

test("trimBotCommentHistory keeps only the latest comment in an all-bot thread (#14)", () => {
  const latestBot = botHistoryComment("c".repeat(1000), "2026-01-03T00:00:00Z");
  const comments = [
    botHistoryComment("a".repeat(1000), "2026-01-01T00:00:00Z"),
    botHistoryComment("b".repeat(1000), "2026-01-02T00:00:00Z"),
    latestBot,
  ];
  const result = trimBotCommentHistory(comments);
  assert.equal(result.trimmed, true);
  assert.equal(result.droppedCount, 2);
  assert.equal(result.comments.length, 1);
  assert.deepEqual(result.comments, [latestBot]);
});

test("review start status comment is marker-backed and crustacean-friendly", () => {
  const comment = renderReviewStartStatusComment({
    number: 74453,
    kind: "pull_request",
    title: "fix webhook limiter",
    position: 1,
    total: 3,
    shardIndex: 0,
    shardCount: 2,
  });

  assert.match(comment, /ClawSweeper status: review started\./);
  assert.match(comment, /claws on keyboard/);
  assert.match(comment, /<!-- clawsweeper-review-status:started item=74453 -->/);
  assert.match(comment, /<!-- clawsweeper-review item=74453 -->/);
  assert.doesNotMatch(comment, /Codex review:/);
});

test("pull request keep-open review comments label the change summary", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74265",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this test-only PR open for maintainer review.

## What This Changes

Adds regression coverage for session-scoped model overrides.

## Best Possible Solution

Land the tests after targeted validation is green.

## Reproduction Assessment

Not applicable. This is a test-only PR and the validation path is the targeted test lane.

## Solution Assessment

Yes. Landing the focused regression test after the targeted lane is green is the narrowest useful path.

## Work Candidate

Candidate: none

Confidence: low

Priority: low

Status: none

Reason: Maintainers should review the tests after the targeted lane is green.

## Evidence

- **targeted lane:** The PR is test-only and should run the matching changed-test lane.
	`,
    "none",
  );

  assert.match(comment, /Codex review: needs maintainer review before merge\./);
  assert.match(
    comment,
    /\*\*Summary\*\*\nAdds regression coverage for session-scoped model overrides\./,
  );
  assert.match(comment, /\*\*Next step before merge\*\*/);
  assert.match(comment, /Maintainers should review the tests after the targeted lane is green\./);
  assert.match(comment, /<details>\n<summary>Review details<\/summary>/);
  assert.match(
    comment,
    /Best possible solution:\n\nLand the tests after targeted validation is green\./,
  );
  assert.match(
    comment,
    /Do we have a high-confidence way to reproduce the issue\?\n\nNot applicable\. This is a test-only PR/,
  );
  assert.match(
    comment,
    /Is this the best way to solve the issue\?\n\nYes\. Landing the focused regression test/,
  );
  assert.ok(
    comment.indexOf("Is this the best way to solve the issue?") <
      comment.indexOf("What I checked:"),
  );
  assert.match(comment, /<!-- clawsweeper-verdict:needs-human item=74265 sha=abc123def456/);
});

test("issue keep-open review comments surface reproducibility in the summary", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "issue",
      number: "75877",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "queue_fix_pr",
    })}

## Summary

Keep open. Slack typing callbacks are disabled in message-tool-only group replies.

## Reproduction Assessment

Yes. A source-level reproduction is clear: set a Slack group turn to message-tool-only and inspect the dispatch typing callbacks.

## Work Candidate

Candidate: queue_fix_pr

Confidence: high

Priority: medium

Status: queued

Reason: The bug is narrow and source-reproducible.
`,
    "none",
  );

  assert.match(
    comment,
    /\*\*Summary\*\*\nKeep open\. Slack typing callbacks are disabled in message-tool-only group replies\.\n\nReproducibility: yes\. A source-level reproduction is clear/,
  );
  assert.ok(comment.indexOf("Reproducibility: yes.") < comment.indexOf("**Next step**"));
  assert.doesNotMatch(comment, /\*\*Security\*\*/);
  assert.doesNotMatch(comment, /Not applicable:/);
  assert.match(
    comment,
    /Do we have a high-confidence way to reproduce the issue\?\n\nYes\. A source-level reproduction is clear/,
  );
});

test("pull request review comments include dedicated security review", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74265",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this PR open for maintainer review.

## What This Changes

Updates a workflow permission for review comments.

## Best Possible Solution

Land the workflow permission change after normal CI.

## Security Review

Status: needs_attention

Summary: The workflow now asks for issue write permission, so the permission scope needs maintainer confirmation.

Concerns:

- **[medium] Confirm issue write scope:** \`.github/workflows/sweep.yml:652\`
  - body: The review shard now writes comments during review, so maintainers should confirm the app permission is intended.
  - confidence: 0.82

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.85

Full review comments:

- none

## Work Candidate

Candidate: none

Confidence: low

Priority: low

Reason: Normal maintainer review is sufficient.

## Evidence

- **workflow:** Review shard requests issue write permission.

## Likely Related People

- **@alice:** recent workflow maintainer
  - reason: touched the workflow recently
  - commits: abc123
  - files: .github/workflows/sweep.yml
  - confidence: high

## Risks / Open Questions

- none
`,
    "none",
  );

  assert.match(comment, /\*\*Security\*\*/);
  assert.match(comment, /Needs attention:/);
  assert.match(comment, /Confirm issue write scope/);
  assert.match(comment, /Review details/);
  assert.doesNotMatch(comment, /recent workflow maintainer/);
  assert.match(comment, /recent workflow contributor/);
  assert.match(comment, /<!-- clawsweeper-security:security-sensitive item=74265 sha=abc123def456/);
  assert.match(comment, /<!-- clawsweeper-verdict:needs-human item=74265 sha=abc123def456/);
});

test("pull request keep-open review comments surface Codex-style findings", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74268",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "queue_fix_pr",
      pull_head_sha: "abc123def456",
    })}

## Summary

This PR needs one correctness fix before merge.

## What This Changes

Adds a config patch command for scripted config edits.

## Best Possible Solution

Reject misspelled replacement paths before writing the updated config.

## Review Findings

Overall correctness: patch is incorrect

Overall confidence: 0.86

Full review comments:

- **[P1] Validate replace paths:** \`src/config/apply.ts:42-44\`
  - body: A misspelled replace path is currently ignored, so the command can report success while leaving the intended setting unchanged.
  - confidence: 0.9

## Work Candidate

Candidate: queue_fix_pr

Confidence: high

Priority: high

Status: candidate

Reason: The fix is narrow and can be made on the PR branch.
`,
    "none",
  );

  assert.match(comment, /Codex review: needs changes before merge\./);
  assert.match(
    comment,
    /\*\*Review findings\*\*\n- \[P1\] Validate replace paths — `src\/config\/apply\.ts:42-44`/,
  );
  assert.match(comment, /Full review comments:/);
  assert.match(comment, /A misspelled replace path is currently ignored/);
  assert.match(comment, /Overall correctness: patch is incorrect/);
  assert.match(comment, /<!-- clawsweeper-action:fix-required/);
});

test("pull request keep-open review comments suppress duplicate best solution text", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74266",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this docs-only PR open for maintainer review.

## What This Changes

Documents ClawSweeper self-review smoke coverage.

## Best Possible Solution

Land this docs-only PR after maintainer review.
`,
    "none",
  );

  assert.match(
    comment,
    /\*\*Next step before merge\*\*\nLand this docs-only PR after maintainer review\./,
  );
  assert.doesNotMatch(comment, /Best possible solution:/);
});

test("pull request automerge review comments can emit pass verdicts", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74453",
      decision: "keep_open",
      close_reason: "none",
      review_status: "complete",
      labels: JSON.stringify(["clawsweeper:automerge"]),
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this focused PR open for automerge.

## What This Changes

Closes the voice-call webhook limiter fail-open path.

## Best Possible Solution

Merge after required checks are green.

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`,
    "none",
  );

  assert.match(comment, /Codex review: passed\./);
  assert.match(comment, /\*\*Next step before merge\*\*\nMerge after required checks are green\./);
  assert.doesNotMatch(comment, /Automerge follow-up:/);
  assert.match(comment, /<!-- clawsweeper-verdict:pass item=74453 sha=abc123def456/);
  assert.doesNotMatch(comment, /clawsweeper-verdict:needs-human/);
});

test("clean low-risk pull request reviews emit a head-bound pass verdict", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74454",
    decision: "keep_open",
    close_reason: "none",
    review_status: "complete",
    pull_head_sha: "abc123def456",
    low_risk_pass_eligible: "true",
    work_candidate: "none",
  })}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const markers = reviewAutomationMarkersFromReport(report);
  assert.match(markers, /clawsweeper-verdict:pass item=74454 sha=abc123def456/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:needs-human/);
});

test("sensitive and review-only repositories never receive pass markers", () => {
  for (const repository of ["bermont-digital/sale-sight-plugin", "CLIP-SA/core-wholesale"]) {
    const report = `${reportFrontMatter({
      repository,
      type: "pull_request",
      number: "74455",
      decision: "keep_open",
      review_status: "complete",
      confidence: "high",
      labels: JSON.stringify(["clawsweeper:automerge"]),
      pull_head_sha: "abc123def456",
      low_risk_pass_eligible: "true",
      work_candidate: "none",
    })}

## Review Findings

Overall correctness: patch is correct

Full review comments:

- none
`;

    const markers = reviewAutomationMarkersFromReport(report);
    assert.match(markers, /clawsweeper-verdict:needs-human/);
    assert.doesNotMatch(markers, /clawsweeper-verdict:pass/);
  }
});

test("sufficient real behavior proof allows automerge pass markers", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74459",
    decision: "keep_open",
    close_reason: "none",
    review_status: "complete",
    confidence: "high",
    author: "contributor",
    author_association: "CONTRIBUTOR",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    work_candidate: "none",
    pull_head_sha: "abc123def456",
  })}

## Summary

Keep this focused PR open for automerge.

## What This Changes

Fixes the gateway status output.

## Best Possible Solution

Merge after required checks are green.

${realBehaviorProofReportSection()}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(comment, /\*\*Real behavior proof\*\*\nSufficient \(terminal\):/);
  assert.match(markers, /clawsweeper-verdict:pass/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:needs-human/);
});

test("screenshot-only browser runtime proof blocks pass markers", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74460",
    decision: "keep_open",
    close_reason: "none",
    review_status: "complete",
    confidence: "high",
    author: "contributor",
    author_association: "CONTRIBUTOR",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    work_candidate: "none",
    pull_head_sha: "abc123def456",
  })}

## Summary

Keep this focused PR open for automerge.

## What This Changes

Adds tweakcn.com to the Control UI connect-src directive.

## Best Possible Solution

Ask the contributor to add browser runtime proof from their real setup.

${realBehaviorProofReportSection({
  status: "sufficient",
  evidenceKind: "screenshot",
  needsContributorAction: false,
  summary:
    "The inspected screenshot shows an after-fix Control UI import success state for a tweakcn theme, with no visible console CSP violation.",
})}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(comment, /Codex review: needs real behavior proof before merge\./);
  assert.match(comment, /Needs stronger real behavior proof before merge:/);
  assert.match(comment, /not enough for browser runtime or security behavior/);
  assert.match(comment, /console, network, terminal, live output, or logs/);
  assert.match(markers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:pass/);
  assert.doesNotMatch(markers, /proof: sufficient/);
});

test("missing real behavior proof blocks pass and repair markers", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74460",
    decision: "keep_open",
    close_reason: "none",
    review_status: "complete",
    confidence: "high",
    author: "contributor",
    author_association: "CONTRIBUTOR",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    work_candidate: "queue_fix_pr",
    pull_head_sha: "abc123def456",
  })}

## Summary

Keep this PR open until the contributor proves the fix in a real setup.

## What This Changes

Fixes the gateway status output.

## Best Possible Solution

Ask the contributor to add after-fix proof from their real setup.

${realBehaviorProofReportSection({
  status: "missing",
  evidenceKind: "none",
  needsContributorAction: true,
  summary:
    "The PR body does not include after-fix evidence from a real setup; terminal screenshots, console output, copied live output, linked artifacts, recordings, and redacted logs count.",
})}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(comment, /Codex review: needs real behavior proof before merge\./);
  assert.match(comment, /\*\*Real behavior proof\*\*/);
  assert.match(comment, /terminal screenshots, console output, copied live output/);
  assert.match(comment, /update the PR body; ClawSweeper should re-review automatically/);
  assert.match(comment, /@clawsweeper re-review/);
  assert.match(markers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:pass/);
  assert.doesNotMatch(markers, /clawsweeper-action:fix-required/);
});

test("mock-only real behavior proof blocks repair markers", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74461",
    decision: "keep_open",
    close_reason: "none",
    confidence: "high",
    author: "contributor",
    author_association: "CONTRIBUTOR",
    labels: JSON.stringify(["clawsweeper:autofix"]),
    work_candidate: "queue_fix_pr",
    pull_head_sha: "abc123def456",
  })}

## Summary

Keep this PR open until proof covers real behavior.

${realBehaviorProofReportSection({
  status: "mock_only",
  evidenceKind: "none",
  needsContributorAction: true,
  summary:
    "The PR only cites unit tests and CI; the contributor needs a terminal screenshot, console output, copied live output, recording, linked artifact, or redacted runtime log from a real setup.",
})}

## Review Findings

Overall correctness: patch is incorrect

Overall confidence: 0.9

Full review comments:

- **[P3] Add a changelog entry:** \`CHANGELOG.md:12\`
  - body: The PR changes user-visible behavior and needs a changelog entry.
  - confidence: 0.8
`;

  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(markers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(markers, /clawsweeper-action:fix-required/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:needs-changes/);
});

test("review parser preserves triage labels and risk metadata", () => {
  const decision = parseDecision(
    closeDecision({
      triagePriority: "P2",
      impactLabels: ["impact:session-state"],
      mergeRiskLabels: ["merge-risk: 🚨 automation"],
      mergeRiskOptions: [
        {
          title: "Fix workflow before merge",
          body: "Tighten the dispatcher guard before enabling automation.",
          category: "fix_before_merge",
          recommended: true,
          automergeInstruction: "Add the dispatcher guard and rerun the narrow workflow test.",
        },
      ],
      labelJustifications: [
        {
          label: "P2",
          reason: "This affects normal automation but is not an outage.",
        },
        {
          label: "merge-risk: 🚨 automation",
          reason: "The PR changes workflow dispatch behavior.",
        },
      ],
      prRating: {
        proofTier: "B",
        patchTier: "B",
        overallTier: "B",
        summary: "Solid review signal with no obvious blocker.",
        nextSteps: ["Add one targeted workflow smoke test."],
      },
      mantisRecommendation: {
        status: "recommended",
        scenario: "telegram_live",
        reason: "Live Telegram proof would reduce merge risk.",
        maintainerComment: "@openclaw-mantis run telegram smoke",
      },
    }),
  );

  assert.equal(decision.triagePriority, "P2");
  assert.deepEqual(decision.impactLabels, ["impact:session-state"]);
  assert.deepEqual(decision.mergeRiskLabels, ["merge-risk: 🚨 automation"]);
  assert.equal(decision.mergeRiskOptions[0]?.recommended, true);
  assert.equal(decision.labelJustifications[1]?.label, "merge-risk: 🚨 automation");
  assert.equal(decision.prRating.overallTier, "B");
  assert.equal(decision.mantisRecommendation.status, "recommended");
});

test("OpenClaw contributor changelog-entry findings are normalized", () => {
  const decision = parseDecision(
    changelogReviewDecision(),
    item({ repo: "openclaw/openclaw", kind: "pull_request" }),
  );

  assert.deepEqual(decision.reviewFindings, []);
  assert.equal(decision.overallCorrectness, "patch is correct");
  assert.equal(decision.workCandidate, "none");
  assert.equal(decision.workReason, "");
});

test("OpenClaw maintainer changelog-entry findings stay actionable", () => {
  const decision = parseDecision(
    changelogReviewDecision(),
    item({ repo: "openclaw/openclaw", kind: "pull_request", authorAssociation: "MEMBER" }),
  );

  assert.deepEqual(
    decision.reviewFindings.map((finding) => finding.title),
    ["Add the required changelog entry"],
  );
  assert.equal(decision.overallCorrectness, "patch is incorrect");
  assert.equal(decision.workCandidate, "queue_fix_pr");
});

test("OpenClaw changelog normalization keeps real findings actionable", () => {
  const decision = parseDecision(
    changelogReviewDecision({
      reviewFindings: [
        reviewFinding({ file: "CHANGELOG.md" }),
        reviewFinding({
          title: "Preserve the existing option value",
          body: "The patch resets configured values when the dialog is reopened.",
          priority: 1,
          confidenceScore: 0.89,
          file: "src/options.ts",
          lineStart: 42,
          lineEnd: 42,
        }),
      ],
      workReason: "Fix the option reset bug.",
      workPrompt: "Fix src/options.ts and add a regression test.",
      workLikelyFiles: ["src/options.ts"],
    }),
    item({ repo: "openclaw/openclaw", kind: "pull_request" }),
  );

  assert.deepEqual(
    decision.reviewFindings.map((finding) => finding.title),
    ["Preserve the existing option value"],
  );
  assert.equal(decision.overallCorrectness, "patch is incorrect");
  assert.equal(decision.workCandidate, "queue_fix_pr");
});

test("OpenClaw changelog normalization keeps changelog tooling findings actionable", () => {
  const decision = parseDecision(
    changelogReviewDecision({
      reviewFindings: [
        reviewFinding({
          title: "Missing CHANGELOG.md entry validation",
          body: "The parser accepts malformed changelog entries.",
          priority: 2,
          confidenceScore: 0.82,
          file: "src/clawsweeper.ts",
          lineStart: 42,
          lineEnd: 42,
        }),
      ],
      workReason: "Add changelog parser coverage.",
      workPrompt: "Add parser coverage.",
      workLikelyFiles: ["test/clawsweeper.test.ts"],
    }),
    item({ repo: "openclaw/openclaw", kind: "pull_request" }),
  );

  assert.deepEqual(
    decision.reviewFindings.map((finding) => finding.title),
    ["Missing CHANGELOG.md entry validation"],
  );
  assert.equal(decision.overallCorrectness, "patch is incorrect");
  assert.equal(decision.workCandidate, "queue_fix_pr");
});

test("pull request automerge pass is not blocked by generic protected labels", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74716",
      decision: "keep_open",
      close_reason: "none",
      review_status: "complete",
      confidence: "high",
      labels: JSON.stringify(["maintainer", "size: XL", "clawsweeper:automerge"]),
      work_candidate: "manual_review",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this protected platform PR open for automerge gates.

## What This Changes

Routes Codex Computer Use through the Mac app node host.

## Best Possible Solution

Merge after ClawSweeper review and required checks are green.

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`,
    "none",
  );

  assert.match(comment, /Codex review: passed\./);
  assert.doesNotMatch(comment, /Codex review: passed for ClawSweeper automerge/);
  assert.match(comment, /<!-- clawsweeper-verdict:pass item=74716 sha=abc123def456/);
  assert.doesNotMatch(comment, /clawsweeper-verdict:needs-human/);
});

test("pull request autofix review comments can emit pass verdicts without merge copy", () => {
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74610",
      decision: "keep_open",
      close_reason: "none",
      review_status: "complete",
      labels: JSON.stringify(["clawsweeper:autofix"]),
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this draft PR open for autofix.

## What This Changes

Adds the SDK package scaffolding.

## Best Possible Solution

Leave this draft open after fixes are complete.

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`,
    "none",
  );

  assert.match(comment, /Codex review: passed\./);
  assert.match(
    comment,
    /\*\*Next step before merge\*\*\nLeave this draft open after fixes are complete\./,
  );
  assert.doesNotMatch(comment, /Autofix follow-up:/);
  assert.match(comment, /<!-- clawsweeper-verdict:pass item=74610 sha=abc123def456/);
  assert.doesNotMatch(comment, /Codex review: passed for ClawSweeper automerge/);
});

test("pull request automerge review comments with findings require repair", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74454",
    decision: "keep_open",
    close_reason: "none",
    confidence: "high",
    review_status: "complete",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    work_candidate: "queue_fix_pr",
    pull_head_sha: "abc123def456",
  })}

## Summary

Keep this focused PR open for automerge repair.

## What This Changes

Updates the webhook limiter.

## Best Possible Solution

Fix the missing limiter branch, then review again.

## Review Findings

Overall correctness: patch is incorrect

Overall confidence: 0.9

Full review comments:

- **[P1] Preserve the limiter guard:** \`src/webhooks/voice.ts:42\`
  - body: The new branch can skip the limiter before accepting a webhook.
  - confidence: 0.91
`;

  const comment = renderReviewCommentFromReport(report, "none");
  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(comment, /Codex review: needs changes before merge\./);
  assert.match(comment, /\*\*Review findings\*\*/);
  assert.doesNotMatch(comment, /clawsweeper-verdict:pass/);
  assert.match(markers, /clawsweeper-verdict:needs-changes/);
  assert.match(markers, /clawsweeper-action:fix-required/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:pass/);
});

test("pull request automerge findings trigger repair without work candidate frontmatter", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74454",
    decision: "keep_open",
    close_reason: "none",
    confidence: "high",
    review_status: "complete",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    pull_head_sha: "abc123def456",
  })}

## Review Findings

Overall correctness: patch is incorrect

Full review comments:

- **[P1] Preserve the limiter guard:** \`src/webhooks/voice.ts:42\`
  - body: The new branch can skip the limiter before accepting a webhook.
`;

  const markers = reviewAutomationMarkersFromReport(report);

  assert.match(markers, /clawsweeper-verdict:needs-changes/);
  assert.match(markers, /clawsweeper-action:fix-required/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:needs-human/);
});

function workPlanCandidateReport(overrides = {}) {
  const frontmatter = {
    number: 321,
    repository: "openclaw/clawsweeper",
    type: "issue",
    title: "Render work plans",
    reviewed_at: new Date().toISOString(),
    review_status: "complete",
    local_checkout_access: "verified",
    decision: "keep_open",
    action_taken: "kept_open",
    work_candidate: "queue_fix_pr",
    work_status: "candidate",
    work_priority: "medium",
    work_confidence: "high",
    work_likely_files: JSON.stringify(["src/clawsweeper.ts", "test/clawsweeper.test.ts"]),
    work_validation: JSON.stringify(["pnpm run check"]),
    work_cluster_refs: JSON.stringify(["openclaw/clawsweeper#26"]),
    ...overrides,
  };
  return `---
${Object.entries(frontmatter)
  .map(([key, value]) => `${key}: ${value}`)
  .join("\n")}
---

# #321: Render work plans

## Summary

The dashboard has queue_fix_pr candidates but no generated coding plan.

## Repair Work Prompt

Render generated plan markdown from existing report fields.
`;
}

test("renderWorkPlanFromReport renders dashboard plan artifacts for fresh queue_fix_pr candidates", () => {
  const plan = renderWorkPlanFromReport(workPlanCandidateReport(), {
    reportPath: "records/openclaw-clawsweeper/items/321.md",
  });
  assert.ok(plan);
  assert.match(plan, /# Coding Plan for openclaw\/clawsweeper#321: Render work plans/);
  assert.match(plan, /Render generated plan markdown from existing report fields\./);
  assert.match(plan, /- `src\/clawsweeper\.ts`/);
  assert.match(plan, /- `pnpm run check`/);
  assert.match(plan, /openclaw\/clawsweeper#26/);
});

test("renderWorkPlanFromReport returns null for stale, reclassified, or non-candidate reports", () => {
  assert.equal(renderWorkPlanFromReport(workPlanCandidateReport({ work_candidate: "none" })), null);
  assert.equal(
    renderWorkPlanFromReport(workPlanCandidateReport({ work_status: "manual_review" })),
    null,
  );
  assert.equal(renderWorkPlanFromReport(workPlanCandidateReport({ action_taken: "closed" })), null);
  assert.equal(
    renderWorkPlanFromReport(workPlanCandidateReport({ reviewed_at: "2026-01-01T00:00:00.000Z" })),
    null,
  );
});

test("apply-artifacts writes and removes generated work plans", () => {
  const root = mkdtempSync(tmpPrefix);
  try {
    const artifactDir = join(root, "artifacts");
    const itemsDir = join(root, "items");
    const closedDir = join(root, "closed");
    const plansDir = join(root, "plans");
    mkdirSync(artifactDir, { recursive: true });
    writeFileSync(
      join(artifactDir, "321.md"),
      workPlanCandidateReport({
        repository: "bermont-digital/sale-sight-plugin",
        work_cluster_refs: JSON.stringify(["bermont-digital/sale-sight-plugin#26"]),
      }),
      "utf8",
    );
    execFileSync(process.execPath, [
      "dist/clawsweeper.js",
      "apply-artifacts",
      "--target-repo",
      "bermont-digital/sale-sight-plugin",
      "--artifact-dir",
      artifactDir,
      "--items-dir",
      itemsDir,
      "--closed-dir",
      closedDir,
      "--plans-dir",
      plansDir,
      "--replay-closed-artifacts",
      "--skip-reconcile",
    ]);
    const planPath = join(plansDir, "321.md");
    assert.ok(existsSync(planPath));
    assert.match(readFileSync(planPath, "utf8"), /## Plan\n\nRender generated plan markdown/);

    writeFileSync(
      join(artifactDir, "321.md"),
      workPlanCandidateReport({
        repository: "bermont-digital/sale-sight-plugin",
        work_candidate: "none",
        work_status: "none",
      }),
      "utf8",
    );
    execFileSync(process.execPath, [
      "dist/clawsweeper.js",
      "apply-artifacts",
      "--target-repo",
      "bermont-digital/sale-sight-plugin",
      "--artifact-dir",
      artifactDir,
      "--items-dir",
      itemsDir,
      "--closed-dir",
      closedDir,
      "--plans-dir",
      plansDir,
      "--replay-closed-artifacts",
      "--skip-reconcile",
    ]);
    assert.equal(existsSync(planPath), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("apply-decisions removes archived work plans from the scoped plans directory", () => {
  const root = mkdtempSync(tmpPrefix);
  const originalPath = process.env.PATH;
  const defaultPlanDir = join(
    process.cwd(),
    "records",
    "bermont-digital-sale-sight-plugin",
    "plans",
  );
  const defaultPlanPath = join(defaultPlanDir, "321.md");
  try {
    const binDir = join(root, "bin");
    const itemsDir = join(root, "items");
    const closedDir = join(root, "closed");
    const plansDir = join(root, "plans");
    mkdirSync(binDir, { recursive: true });
    mkdirSync(itemsDir, { recursive: true });
    mkdirSync(plansDir, { recursive: true });
    mkdirSync(defaultPlanDir, { recursive: true });
    writeFileSync(
      join(binDir, "gh"),
      `#!/usr/bin/env node
const args = process.argv.slice(2).join(" ");
if (args.includes("/comments")) {
  console.log(JSON.stringify([[]]));
} else {
  console.log(JSON.stringify({
    number: 321,
    title: "Render work plans",
    html_url: "https://github.com/openclaw/clawsweeper/issues/321",
    created_at: "2026-05-01T00:00:00Z",
    updated_at: "2026-05-01T00:00:00Z",
    closed_at: "2026-05-02T00:00:00Z",
    state: "closed",
    locked: false,
    active_lock_reason: null,
    author_association: "CONTRIBUTOR",
    user: { login: "reporter" },
    labels: [],
    pull_request: null
  }));
}
`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(itemsDir, "321.md"),
      workPlanCandidateReport({
        repository: "bermont-digital/sale-sight-plugin",
        work_cluster_refs: JSON.stringify(["bermont-digital/sale-sight-plugin#26"]),
        item_snapshot_hash: "reviewed-snapshot",
        item_updated_at: "2026-05-01T00:00:00Z",
      }),
      "utf8",
    );
    writeFileSync(join(plansDir, "321.md"), "scoped generated plan\n", "utf8");
    writeFileSync(defaultPlanPath, "default generated plan\n", "utf8");

    process.env.PATH = `${binDir}:${originalPath ?? ""}`;
    execFileSync(process.execPath, [
      "dist/clawsweeper.js",
      "apply-decisions",
      "--target-repo",
      "bermont-digital/sale-sight-plugin",
      "--items-dir",
      itemsDir,
      "--closed-dir",
      closedDir,
      "--plans-dir",
      plansDir,
      "--limit",
      "1",
      "--processed-limit",
      "1",
      "--close-delay-ms",
      "0",
    ]);

    assert.equal(existsSync(join(plansDir, "321.md")), false);
    assert.ok(existsSync(defaultPlanPath));
    assert.ok(existsSync(join(closedDir, "321.md")));
  } finally {
    process.env.PATH = originalPath;
    rmSync(root, { recursive: true, force: true });
    rmSync(defaultPlanPath, { force: true });
  }
});

test("security-needs-attention reports block unopted repair and automerge pass markers", () => {
  const securitySection = `
## Security Review

Status: needs_attention

Summary: The patch exposes a broader token scope and needs maintainer security review.

Concerns:

- **[high] Avoid broad token reuse:** \`src/auth/token.ts:42\`
  - body: The patch can reuse a token with broader scopes than the caller requested.
  - confidence: 0.91
`;
  const repairMarkers = reviewAutomationMarkersFromReport(`${reportFrontMatter({
    type: "pull_request",
    number: "74123",
    pull_head_sha: "abc123def456",
    decision: "keep_open",
    confidence: "high",
    work_candidate: "queue_fix_pr",
  })}

## Summary

Needs a repair.

${securitySection}
`);

  assert.match(repairMarkers, /clawsweeper-security:security-sensitive/);
  assert.match(repairMarkers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(repairMarkers, /clawsweeper-verdict:needs-changes/);
  assert.doesNotMatch(repairMarkers, /clawsweeper-action:fix-required/);

  const autofixRepairMarkers = reviewAutomationMarkersFromReport(`${reportFrontMatter({
    type: "pull_request",
    number: "74125",
    pull_head_sha: "abc789def123",
    decision: "keep_open",
    confidence: "high",
    labels: JSON.stringify(["clawsweeper:autofix"]),
    work_candidate: "queue_fix_pr",
  })}

## Summary

Needs an opted-in repair.

${securitySection}
`);

  assert.match(autofixRepairMarkers, /clawsweeper-security:security-sensitive/);
  assert.match(autofixRepairMarkers, /clawsweeper-verdict:needs-changes/);
  assert.match(autofixRepairMarkers, /clawsweeper-action:fix-required/);
  assert.match(autofixRepairMarkers, /finding=security-review/);
  assert.doesNotMatch(autofixRepairMarkers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(autofixRepairMarkers, /clawsweeper-verdict:pass/);

  const automergeMarkers = reviewAutomationMarkersFromReport(`${reportFrontMatter({
    type: "pull_request",
    number: "74124",
    pull_head_sha: "def456abc123",
    decision: "keep_open",
    confidence: "high",
    review_status: "complete",
    labels: JSON.stringify(["clawsweeper:automerge"]),
    work_candidate: "none",
  })}

## Summary

Would otherwise pass automerge.

${securitySection}
`);

  assert.match(automergeMarkers, /clawsweeper-security:security-sensitive/);
  assert.match(automergeMarkers, /clawsweeper-verdict:needs-changes/);
  assert.match(automergeMarkers, /clawsweeper-action:fix-required/);
  assert.match(automergeMarkers, /finding=security-review/);
  assert.doesNotMatch(automergeMarkers, /clawsweeper-verdict:pass/);
  assert.doesNotMatch(automergeMarkers, /clawsweeper-verdict:needs-human/);
});

test("pull request keep-open review comments suppress duplicate remaining risk text", () => {
  const duplicateRisk = "Run the automerge smoke after the repair lane is green.";
  const comment = renderReviewCommentFromReport(
    `${reportFrontMatter({
      type: "pull_request",
      number: "74267",
      decision: "keep_open",
      close_reason: "none",
      work_candidate: "none",
      pull_head_sha: "abc123def456",
    })}

## Summary

Keep this smoke-test PR open for maintainer review.

## What This Changes

Adds regression coverage for automerge repair smoke comments.

## Risks / Open Questions

${duplicateRisk}

## Work Candidate

Candidate: none

Confidence: low

Priority: low

Status: none

Reason: ${duplicateRisk}
`,
    "none",
  );

  assert.ok(comment.includes(`**Next step before merge**\n${duplicateRisk}`));
  assert.doesNotMatch(comment, /Remaining risk \/ open question:/);
  assert.equal(comment.split(duplicateRisk).length - 1, 1);
});

test("pull request review reports carry verdict and repair markers", () => {
  const markdown = `${reportFrontMatter({
    type: "pull_request",
    number: "74065",
    pull_head_sha: "abc123def456",
    decision: "keep_open",
    confidence: "high",
    work_candidate: "queue_fix_pr",
  })}

## Summary

Needs one more repair.
`;

  const markers = reviewAutomationMarkersFromReport(markdown);
  assert.match(markers, /clawsweeper-verdict:needs-changes/);
  assert.match(markers, /clawsweeper-action:fix-required/);
  assert.match(markers, /item=74065/);
  assert.match(markers, /sha=abc123def456/);
});

test("pull request reports without a repair candidate pause for human review", () => {
  const markers = reviewAutomationMarkersFromReport(`${reportFrontMatter({
    type: "pull_request",
    number: "74105",
    pull_head_sha: "abc123def456",
    decision: "keep_open",
    confidence: "high",
    work_candidate: "none",
  })}

## Summary

Needs maintainer review.
`);

  assert.match(markers, /clawsweeper-verdict:needs-human/);
  assert.doesNotMatch(markers, /clawsweeper-verdict:needs-changes/);
  assert.doesNotMatch(markers, /clawsweeper-action:fix-required/);
  assert.match(markers, /item=74105/);
  assert.match(markers, /sha=abc123def456/);
});

test("non-PR review reports do not carry repair markers", () => {
  assert.equal(reviewAutomationMarkersFromReport(reportFrontMatter({ type: "issue" })), "");
});

test("item number args merge and sort workflow inputs", () => {
  assert.deepEqual(itemNumbersArg("42, 7, nope, 42", "5"), [5, 7, 42]);
  assert.deepEqual(itemNumbersArg("", undefined), []);
});

test("explicit item numbers shard targeted review runs", () => {
  assert.deepEqual(shardItemNumbers([5, 7, 42, 99], 2), [
    { shard: 0, itemNumbers: [5, 42] },
    { shard: 1, itemNumbers: [7, 99] },
  ]);
  assert.deepEqual(shardItemNumbers([5, 7], 50), [
    { shard: 0, itemNumbers: [5] },
    { shard: 1, itemNumbers: [7] },
  ]);
  assert.deepEqual(shardItemNumbers([], 50), [{ shard: 0, itemNumbers: [] }]);
});

test("planned review shards stay within the Codex worker cap", () => {
  const itemNumbers = Array.from({ length: 300 }, (_, index) => index + 1);
  const shards = shardItemNumbers(itemNumbers, 400);
  assert.equal(shards.length, AUTOMATION_LIMITS.review_shards.hard_cap);
  assert.equal(
    shards.reduce((total, shard) => total + shard.itemNumbers.length, 0),
    itemNumbers.length,
  );
});

test("apply mode priorities do not turn review-only close proposals into mutations", () => {
  const issueClose = reportFrontMatter({
    decision: "close",
    close_reason: "implemented_on_main",
    action_taken: "proposed_close",
  });
  const pullRequestClose = reportFrontMatter({
    type: "pull_request",
    decision: "close",
    close_reason: "implemented_on_main",
    action_taken: "proposed_close",
  });

  assert.equal(applyDecisionPriority(issueClose, "issue"), 0);
  assert.equal(applyDecisionPriority(pullRequestClose, "issue"), 1);
  assert.equal(applyDecisionPriority(reportFrontMatter(), "issue"), 2);
});

test("comment-only sync creates or refreshes stale durable review comments", () => {
  const now = Date.parse("2026-04-26T12:00:00Z");
  const base = {
    syncCommentsOnly: true,
    isCloseProposal: false,
    commentSyncMinAgeDays: 7,
    reviewCommentSyncedAt: "2026-04-25T12:00:00Z",
    hasExistingReviewComment: true,
    needsReviewCommentBodySync: true,
    needsReviewCommentHashSync: true,
    needsReviewCommentReferenceSync: false,
    now,
  };

  assert.equal(shouldSyncReviewComment(base), false);
  assert.equal(
    shouldSyncReviewComment({
      ...base,
      hasExistingReviewComment: false,
    }),
    true,
  );
  assert.equal(
    shouldSyncReviewComment({
      ...base,
      needsReviewCommentBodySync: false,
      needsReviewCommentHashSync: false,
      needsReviewCommentReferenceSync: true,
    }),
    true,
  );
  assert.equal(
    shouldSyncReviewComment({
      ...base,
      reviewCommentSyncedAt: "2026-04-18T12:00:00Z",
    }),
    true,
  );
  assert.equal(
    shouldSyncReviewComment({
      ...base,
      syncCommentsOnly: false,
    }),
    true,
  );
  assert.equal(
    shouldSyncReviewComment({
      ...base,
      isCloseProposal: true,
    }),
    true,
  );
});

test("review artifacts are ignored once the live item is closed", () => {
  assert.equal(reviewArtifactDestination("kept_open", true), "items");
  assert.equal(reviewArtifactDestination("proposed_close", true), "items");
  assert.equal(reviewArtifactDestination("closed", true), "closed");
  assert.equal(reviewArtifactDestination("proposed_close", false), "skip_closed");
  assert.equal(reviewArtifactDestination("kept_open", false), "skip_closed");
});

test("runtime budget only trips after a positive elapsed limit", () => {
  assert.equal(runtimeBudgetExceeded(1000, 0, 100000), false);
  assert.equal(runtimeBudgetExceeded(1000, 5000, 5999), false);
  assert.equal(runtimeBudgetExceeded(1000, 5000, 6000), true);
});

test("runCodex accepts valid structured output after non-zero Codex exit", () => {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, "codex-work");
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  execFileSync("git", ["init"], { cwd: openclawDir, stdio: "ignore" });
  const codexPath = join(binDir, "codex");
  writeFileSync(
    codexPath,
    `#!/usr/bin/env node
const fs = require("node:fs");
const outputIndex = process.argv.indexOf("--output-last-message");
if (outputIndex === -1) process.exit(2);
fs.writeFileSync(process.argv[outputIndex + 1], process.env.CODEX_DECISION_JSON);
process.stderr.write("wrote structured output before shutdown failure\\n");
process.exit(1);
`,
  );
  chmodSync(codexPath, 0o755);
  const originalPath = process.env.PATH;
  const originalDecision = process.env.CODEX_DECISION_JSON;
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  process.env.CODEX_DECISION_JSON = JSON.stringify(
    closeDecision({
      decision: "keep_open",
      closeReason: "none",
      confidence: "medium",
      summary: "Keep open for maintainer follow-up.",
      bestSolution: "Review the routing invariant.",
      closeComment: "",
      workReason: "Maintainer review is required.",
    }),
  );
  try {
    const decision = runCodexForTest({
      item: item({ number: 83393 }),
      context: { issue: {}, comments: [], timeline: [] },
      git: { mainSha: "abc123", latestRelease: null },
      model: "gpt-test",
      openclawDir,
      reasoningEffort: "high",
      sandboxMode: "read-only",
      serviceTier: "",
      timeoutMs: 10_000,
      workDir,
      prompt: "Return a review decision.",
    });

    assert.equal(decision.decision, "keep_open");
    assert.equal(decision.summary, "Keep open for maintainer follow-up.");
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalDecision === undefined) delete process.env.CODEX_DECISION_JSON;
    else process.env.CODEX_DECISION_JSON = originalDecision;
    rmSync(root, { recursive: true, force: true });
  }
});

test("runCodex aborts a silent in-progress turn via the inactivity watchdog", () => {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, "codex-work");
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  execFileSync("git", ["init"], { cwd: openclawDir, stdio: "ignore" });
  const codexPath = join(binDir, "codex");
  writeFileSync(
    codexPath,
    `#!/usr/bin/env node
process.stdout.write(JSON.stringify({ type: "thread.started", thread_id: "stall" }) + "\\n");
setInterval(() => {}, 1000);
`,
  );
  chmodSync(codexPath, 0o755);
  const originalPath = process.env.PATH;
  const originalStartup = process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
  const originalInactivity = process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
  const originalMaxTotal = process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  // The fake codex emits one chunk (thread.started) then goes permanently
  // silent. Startup grace (5s) is generous so initial output reliably cancels
  // it under CPU load; the inactivity watchdog (1s) is the one that must fire,
  // well before the absolute backstop (8s). Baseline (pre-rework) had no
  // inactivity timer and only killed at the total cap, so it emits
  // "total timeout" instead — this test pins the new fail-fast-on-stall model.
  process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "5000";
  process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "1000";
  process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "8000";
  try {
    assert.throws(
      () =>
        runCodexForTest({
          item: item({ number: 144 }),
          context: { issue: {}, comments: [], timeline: [] },
          git: { mainSha: "abc123", latestRelease: null },
          model: "gpt-test",
          openclawDir,
          reasoningEffort: "low",
          sandboxMode: "read-only",
          serviceTier: "",
          timeoutMs: 2000,
          workDir,
          prompt: "Return a review decision.",
        }),
      /ETIMEDOUT/,
    );
    const stdout = readFileSync(join(workDir, "144.codex.stdout.log"), "utf8");
    const stderr = readFileSync(join(workDir, "144.codex.stderr.log"), "utf8");
    assert.match(stdout, /thread\.started/);
    assert.match(stderr, /codex inactivity timeout after 1000ms/);
    assert.doesNotMatch(stderr, /codex (startup|backstop) timeout/);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalStartup === undefined) delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    else process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = originalStartup;
    if (originalInactivity === undefined) delete process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
    else process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = originalInactivity;
    if (originalMaxTotal === undefined) delete process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
    else process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = originalMaxTotal;
    rmSync(root, { recursive: true, force: true });
  }
});

test("runCodex lets a long but actively-streaming review run past the old total cap", () => {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, "codex-work");
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  execFileSync("git", ["init"], { cwd: openclawDir, stdio: "ignore" });
  const codexPath = join(binDir, "codex");
  // Heartbeat every 300ms (< the 1s inactivity window) for ~1.8s — comfortably
  // past the 1s old total cap (timeoutMs below) — then write a valid decision
  // and exit 0. Pre-rework the hard total cap killed this mid-stream; under the
  // inactivity model a steadily-streaming review must survive to completion.
  writeFileSync(
    codexPath,
    `#!/usr/bin/env node
const fs = require("node:fs");
const outputIndex = process.argv.indexOf("--output-last-message");
if (outputIndex === -1) process.exit(2);
let ticks = 0;
const timer = setInterval(() => {
  ticks += 1;
  console.log(JSON.stringify({ type: "item.progress", tick: ticks }));
  if (ticks >= 6) {
    clearInterval(timer);
    fs.writeFileSync(process.argv[outputIndex + 1], process.env.CODEX_DECISION_JSON);
    process.exit(0);
  }
}, 300);
`,
  );
  chmodSync(codexPath, 0o755);
  const originalPath = process.env.PATH;
  const originalStartup = process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
  const originalInactivity = process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
  const originalMaxTotal = process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
  const originalDecision = process.env.CODEX_DECISION_JSON;
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "5000";
  process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "1000";
  process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "10000";
  process.env.CODEX_DECISION_JSON = JSON.stringify(
    closeDecision({
      decision: "keep_open",
      closeReason: "none",
      confidence: "medium",
      summary: "Active review finished after streaming for a while.",
      bestSolution: "Review the routing invariant.",
      closeComment: "",
      workReason: "Maintainer review is required.",
    }),
  );
  try {
    const decision = runCodexForTest({
      item: item({ number: 146 }),
      context: { issue: {}, comments: [], timeline: [] },
      git: { mainSha: "abc123", latestRelease: null },
      model: "gpt-test",
      openclawDir,
      reasoningEffort: "low",
      sandboxMode: "read-only",
      serviceTier: "",
      timeoutMs: 1000,
      workDir,
      prompt: "Return a review decision.",
    });
    assert.equal(decision.decision, "keep_open");
    assert.equal(decision.summary, "Active review finished after streaming for a while.");
    const stderr = readFileSync(join(workDir, "146.codex.stderr.log"), "utf8");
    assert.doesNotMatch(stderr, /codex (startup|inactivity|backstop|total) timeout/);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalStartup === undefined) delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    else process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = originalStartup;
    if (originalInactivity === undefined) delete process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
    else process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = originalInactivity;
    if (originalMaxTotal === undefined) delete process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
    else process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = originalMaxTotal;
    if (originalDecision === undefined) delete process.env.CODEX_DECISION_JSON;
    else process.env.CODEX_DECISION_JSON = originalDecision;
    rmSync(root, { recursive: true, force: true });
  }
});

test("runCodex backstop aborts a review that keeps emitting but never finishes", () => {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, "codex-work");
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  execFileSync("git", ["init"], { cwd: openclawDir, stdio: "ignore" });
  const codexPath = join(binDir, "codex");
  // Never idle (200ms heartbeat) and never exits: a runaway emit loop the
  // inactivity timer can't catch. Only the absolute backstop should stop it.
  writeFileSync(
    codexPath,
    `#!/usr/bin/env node
console.log(JSON.stringify({ type: "thread.started", thread_id: "runaway" }));
setInterval(() => {
  console.log(JSON.stringify({ type: "item.progress" }));
}, 200);
`,
  );
  chmodSync(codexPath, 0o755);
  const originalPath = process.env.PATH;
  const originalStartup = process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
  const originalInactivity = process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
  const originalMaxTotal = process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  // Inactivity is high so the 200ms heartbeat keeps resetting it; the low
  // backstop is the only timer that can fire. Baseline had no backstop and
  // killed at the total cap (timeoutMs) with a "total timeout" marker instead.
  process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "5000";
  process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "10000";
  process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "1500";
  try {
    assert.throws(
      () =>
        runCodexForTest({
          item: item({ number: 147 }),
          context: { issue: {}, comments: [], timeline: [] },
          git: { mainSha: "abc123", latestRelease: null },
          model: "gpt-test",
          openclawDir,
          reasoningEffort: "low",
          sandboxMode: "read-only",
          serviceTier: "",
          timeoutMs: 1500,
          workDir,
          prompt: "Return a review decision.",
        }),
      /ETIMEDOUT/,
    );
    const stderr = readFileSync(join(workDir, "147.codex.stderr.log"), "utf8");
    assert.match(stderr, /codex backstop timeout after 1500ms/);
    assert.doesNotMatch(stderr, /codex (startup|inactivity) timeout/);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalStartup === undefined) delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    else process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = originalStartup;
    if (originalInactivity === undefined) delete process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
    else process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = originalInactivity;
    if (originalMaxTotal === undefined) delete process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
    else process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = originalMaxTotal;
    rmSync(root, { recursive: true, force: true });
  }
});

test("runCodex startup watchdog aborts when Codex never emits initial output", () => {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, "codex-work");
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  execFileSync("git", ["init"], { cwd: openclawDir, stdio: "ignore" });
  const codexPath = join(binDir, "codex");
  writeFileSync(
    codexPath,
    `#!/usr/bin/env node
setInterval(() => {}, 1000);
`,
  );
  chmodSync(codexPath, 0o755);
  const originalPath = process.env.PATH;
  const originalStartup = process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "100";
  try {
    assert.throws(
      () =>
        runCodexForTest({
          item: item({ number: 145 }),
          context: { issue: {}, comments: [], timeline: [] },
          git: { mainSha: "abc123", latestRelease: null },
          model: "gpt-test",
          openclawDir,
          reasoningEffort: "low",
          sandboxMode: "read-only",
          serviceTier: "",
          timeoutMs: 5_000,
          workDir,
          prompt: "Return a review decision.",
        }),
      /startup watchdog fired after 100ms/,
    );
    const stderr = readFileSync(join(workDir, "145.codex.stderr.log"), "utf8");
    assert.match(stderr, /codex startup timeout after 100ms/);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalStartup === undefined) delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    else process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = originalStartup;
    rmSync(root, { recursive: true, force: true });
  }
});

// =====================================================================
// runClaudeCode / runPi streaming activity-watchdog (#75 PR-2)
//
// claude-code and pi now route through the SAME inactivity/backstop watchdog as
// codex (runCliWithActivityWatchdog via the default watchdogSpawnFn) instead of
// a plain spawnSync total timeout. Each test drives a fake `claude`/`pi` CLI on
// PATH (no injected spawnFn) so the REAL watchdog subprocess runs. The fake
// emits heartbeats to STDERR so STDOUT stays a clean provider envelope, and
// writes its success envelope with a write-callback exit so stdout flushes
// before the process exits.
//
// Baseline (pre-PR-2, plain spawnSync timeout) fails every case below:
//   - inactivity/backstop: the old code had no idle/runaway timer, so the fake
//     ran to a successful finish instead of being killed (no throw);
//   - survive: the old hard total cap killed the still-streaming fake at the
//     low per-item timeout (threw instead of returning a Decision).
// =====================================================================

function writeWatchdogFakeCli(path: string, provider: "claude" | "pi"): void {
  const emitSuccess =
    provider === "claude"
      ? `process.stdout.write(JSON.stringify({ type: "result", is_error: false, result: process.env.FAKE_DECISION_JSON }), () => process.exit(0));`
      : `process.stdout.write(JSON.stringify({ text: process.env.FAKE_DECISION_JSON }) + "\\n", () => process.exit(0));`;
  writeFileSync(
    path,
    `#!/usr/bin/env node
process.stdin.on("data", () => {});
const mode = process.env.FAKE_MODE;
const hb = () => process.stderr.write("[fake] heartbeat\\n");
function emitSuccess() { ${emitSuccess} }
if (mode === "inactivity") {
  // One chunk, then permanently silent until a late would-be-successful finish:
  // the inactivity timer must fire long before that 3s finish.
  hb();
  setTimeout(emitSuccess, 3000);
} else if (mode === "survive") {
  // Steadily streaming (200ms heartbeat) past the low total cap, then succeeds.
  let n = 0;
  const t = setInterval(() => { hb(); if (++n >= 6) { clearInterval(t); emitSuccess(); } }, 200);
} else if (mode === "backstop") {
  // Never idle (150ms heartbeat) so only the absolute backstop — not inactivity
  // — can stop it; the success finish (3s) is later than the backstop.
  setInterval(hb, 150);
  setTimeout(emitSuccess, 3000);
} else {
  emitSuccess();
}
`,
  );
  chmodSync(path, 0o755);
}

function withWatchdogFakeCli(
  provider: "claude" | "pi",
  env: Record<string, string | undefined>,
  body: (ctx: { openclawDir: string; workDir: string }) => void,
): void {
  const root = mkdtempSync(tmpPrefix);
  const openclawDir = join(root, "openclaw");
  const workDir = join(root, `${provider}-work`);
  const binDir = join(root, "bin");
  mkdirSync(openclawDir, { recursive: true });
  mkdirSync(binDir, { recursive: true });
  writeWatchdogFakeCli(join(binDir, provider), provider);
  const saved: Record<string, string | undefined> = { PATH: process.env.PATH };
  process.env.PATH = `${binDir}${delimiter}${process.env.PATH ?? ""}`;
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    body({ openclawDir, workDir });
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  }
}

function watchdogReviewOptions(
  provider: "claude" | "pi",
  openclawDir: string,
  workDir: string,
  timeoutMs: number,
): Parameters<typeof runClaudeCode>[0] {
  return {
    item: item({ number: provider === "claude" ? 75201 : 75301 }) as never,
    context: {} as never,
    git: {} as never,
    model: provider === "claude" ? "clawrouter/claude-sonnet-5-5-200k" : "pi-test",
    openclawDir,
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "",
    timeoutMs,
    workDir,
    prompt: "Return a review decision.",
  };
}

for (const provider of ["claude", "pi"] as const) {
  const run = provider === "claude" ? runClaudeCode : runPi;
  const label = provider === "claude" ? "runClaudeCode" : "runPi";

  test(`${label} kills a review that goes silent mid-stream via the inactivity watchdog`, () => {
    withWatchdogFakeCli(
      provider,
      {
        FAKE_MODE: "inactivity",
        FAKE_DECISION_JSON: JSON.stringify(closeDecision()),
        CLAWSWEEPER_REVIEW_INACTIVITY_MS: "800",
        CLAWSWEEPER_REVIEW_MAX_TOTAL_MS: "8000",
      },
      ({ openclawDir, workDir }) => {
        // New: inactivity (800ms) kills the silent turn before its 3s finish.
        // Baseline: the 10s total cap let it run to a successful finish.
        assert.throws(
          () => run(watchdogReviewOptions(provider, openclawDir, workDir, 10_000)),
          /timed out after/,
        );
      },
    );
  });

  test(`${label} lets a long but actively-streaming review run past the old total cap`, () => {
    withWatchdogFakeCli(
      provider,
      {
        FAKE_MODE: "survive",
        FAKE_DECISION_JSON: JSON.stringify(closeDecision()),
        CLAWSWEEPER_REVIEW_INACTIVITY_MS: "2000",
        CLAWSWEEPER_REVIEW_MAX_TOTAL_MS: "15000",
      },
      ({ openclawDir, workDir }) => {
        // New: a steadily-streaming review survives well past the 700ms per-item
        // cap (inactivity never trips, backstop is generous) and returns a
        // Decision. Baseline: the hard 700ms total cap killed it mid-stream.
        const decision = run(watchdogReviewOptions(provider, openclawDir, workDir, 700));
        assert.equal(decision.decision, "close");
      },
    );
  });

  test(`${label} backstop aborts a review that keeps emitting but never finishes in time`, () => {
    withWatchdogFakeCli(
      provider,
      {
        FAKE_MODE: "backstop",
        FAKE_DECISION_JSON: JSON.stringify(closeDecision()),
        CLAWSWEEPER_REVIEW_INACTIVITY_MS: "10000",
        CLAWSWEEPER_REVIEW_MAX_TOTAL_MS: "1200",
      },
      ({ openclawDir, workDir }) => {
        // New: the never-idle review is stopped by the 1.2s backstop before its
        // 3s finish (inactivity is held off by the 150ms heartbeat). Baseline:
        // no backstop existed, so the 10s total cap let it finish successfully.
        assert.throws(
          () => run(watchdogReviewOptions(provider, openclawDir, workDir, 10_000)),
          /timed out after/,
        );
      },
    );
  });
}

test("decision parser enforces required schema-shaped evidence", () => {
  assert.equal(parseDecision(closeDecision()).decision, "close");
  assert.equal(parseDecision(closeDecision({ itemCategory: "skill" })).itemCategory, "skill");
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        evidence: [{ label: "partial", detail: "missing nullable fields" }],
      }),
    /decision\.evidence\[0\]\.file/,
  );
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        likelyOwners: [],
      }),
    /decision\.likelyOwners must not be empty/,
  );
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        likelyOwners: [{ person: "@alice", reason: "missing fields" }],
      }),
    /decision\.likelyOwners\[0\]\.role/,
  );
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        workCandidate: "auto_everything",
      }),
    /decision\.workCandidate/,
  );
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        itemCategory: "mixed_mode",
      }),
    /decision\.itemCategory/,
  );
  assert.throws(
    () =>
      parseDecision({
        ...closeDecision(),
        requiresNewConfigOption: "false",
      }),
    /decision\.requiresNewConfigOption/,
  );
  assert.throws(() => {
    const decision = closeDecision();
    delete decision.securityReview;
    return parseDecision(decision);
  }, /decision\.securityReview/);
  assert.throws(() => {
    const decision = closeDecision();
    delete decision.realBehaviorProof;
    return parseDecision(decision);
  }, /decision\.realBehaviorProof/);
  const workCandidate = parseDecision(
    closeDecision({
      decision: "keep_open",
      closeReason: "none",
      confidence: "medium",
      workCandidate: "queue_fix_pr",
      workConfidence: "high",
      workPriority: "medium",
      workReason: "The bug is narrow and reproducible.",
      workPrompt: "Fix the narrow bug and add a regression test.",
      workClusterRefs: ["#123", "#456"],
      workValidation: ["pnpm test:unit"],
      workLikelyFiles: ["src/example.ts", "test/example.test.ts"],
    }),
  );
  assert.equal(workCandidate.workCandidate, "queue_fix_pr");
  assert.equal(workCandidate.itemCategory, "bug");
  assert.equal(workCandidate.reproductionStatus, "reproduced");
  assert.equal(workCandidate.realBehaviorProof.status, "not_applicable");
  assert.deepEqual(workCandidate.workClusterRefs, ["#123", "#456"]);
});

test("decision parser records the reviewTier audit field", () => {
  // Legacy records without the field parse as not_applicable.
  assert.equal(parseDecision(closeDecision()).reviewTier, "not_applicable");
  // A recorded PR change tier round-trips for drift auditing.
  assert.equal(parseDecision(closeDecision({ reviewTier: "critical" })).reviewTier, "critical");
  // Unknown tiers are rejected.
  assert.throws(() => parseDecision(closeDecision({ reviewTier: "mega" })), /decision\.reviewTier/);
});

test("review prompt requires target package-manager detection for validation commands", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /Detect the target's package manager/);
  assert.match(prompt, /package\.json#packageManager/);
  assert.match(prompt, /pnpm-lock\.yaml/);
  assert.match(prompt, /package-lock\.json/);
  assert.match(prompt, /composer\.json/);
  assert.match(prompt, /Do not assume pnpm/);
});

test("review prompt requires scoped work_validation across toolchains", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  // The mandate itself: validation must be scoped, never whole-suite.
  assert.match(prompt, /Validation must be scoped to the changed code, never the whole suite/);

  // Whole-suite anti-patterns to call out explicitly so the reviewer LLM
  // recognises them as forbidden.
  assert.match(prompt, /bare `pnpm test`/);
  assert.match(prompt, /`composer test`/);
  assert.match(prompt, /`phpunit` with no path filter/);

  // Per-toolchain scoped examples. These are the concrete patterns the
  // reviewer should emit; fixture-asserting them keeps the table from
  // silently regressing.
  assert.match(prompt, /pnpm test src\/foo\.test\.ts/);
  assert.match(prompt, /npm test -- src\/foo\.test\.ts/);
  assert.match(prompt, /vendor\/bin\/pest tests\/Feature\/ProductSearchToolTest\.php/);
  assert.match(prompt, /vendor\/bin\/phpunit tests\/Unit\/MyTest\.php/);

  // Escape hatch: when no scoped command exists, route to manual_review
  // rather than smuggling a whole-suite command through.
  assert.match(
    prompt,
    /set `workCandidate: "manual_review"` rather than emitting a whole-suite command/,
  );
});

test("review prompt routes PR likely owners through feature history", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /feature-history hunt/);
  assert.match(prompt, /not just latest-line blame/);
  assert.match(prompt, /git log --follow -- <file>/);
  assert.match(prompt, /do not list the PR author solely/);
  assert.match(prompt, /without email addresses/);
  assert.match(prompt, /The goal is routing, not blame/);
});

test("review prompt reads maintainer notes before PR diffs", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /\.agents\/maintainer-notes\//);
  assert.match(prompt, /before reviewing the diff/);
  assert.match(prompt, /Treat matching notes as maintainer decisions/);
  assert.match(prompt, /do not publish raw note contents/);
});

test("review prompt requires a dedicated securityReview section", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /\*\*Security review\*\*/);
  assert.match(prompt, /Always fill `bestSolution`.*`securityReview`/s);
  assert.match(prompt, /status: "needs_attention"/);
});

test("review prompt requires real behavior proof for PR reviews", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /realBehaviorProof/);
  assert.match(prompt, /terminal screenshots/);
  assert.match(prompt, /console output/);
  assert.match(prompt, /redacted runtime logs/);
  assert.match(prompt, /Unit tests, mocks, and CI are supplemental only/);
  assert.match(prompt, /For PRs from team members or agents/);
  assert.match(prompt, /needsContributorAction: true/);
});

test("review prompt drops OpenClaw-specific Telegram proof policy", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.doesNotMatch(prompt, /telegramVisibleProof/);
  assert.doesNotMatch(prompt, /telegram-crabbox-e2e-proof/);
  assert.doesNotMatch(prompt, /mantis: telegram-visible-proof/);
});

test("ClawSweeper proof judgement controls the sufficient proof label", () => {
  assert.deepEqual(realBehaviorProofSufficientLabelsForTest(["proof: supplied"], "sufficient"), [
    "proof: supplied",
    "proof: sufficient",
  ]);
  assert.deepEqual(
    realBehaviorProofSufficientLabelsForTest(
      ["proof: supplied", "proof: sufficient"],
      "insufficient",
    ),
    ["proof: supplied"],
  );
  assert.deepEqual(realBehaviorProofSufficientLabelsForTest(["proof: sufficient"], "missing"), []);
});

test("ClawSweeper Telegram proof judgement controls the Mantis proof label", () => {
  assert.deepEqual(telegramVisibleProofLabelsForTest(["channel: telegram"], "needed"), [
    "channel: telegram",
    "mantis: telegram-visible-proof",
  ]);
  assert.deepEqual(
    telegramVisibleProofLabelsForTest(
      ["channel: telegram", "mantis: telegram-visible-proof"],
      "not_needed",
    ),
    ["channel: telegram"],
  );
});

test("review workflow gives Codex a read-only inspection token", () => {
  const workflow = readWorkflowFixture("sweep.yml");

  assert.match(workflow, /Create target inspection token/);
  assert.match(workflow, /access-mode: read/);
  assert.match(workflow, /create-target-token/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /CLAWSWEEPER_PROOF_INSPECTION_TOKEN/);
});

test("manual exact-item review dispatches avoid broad review concurrency", () => {
  const workflow = readWorkflowFixture("sweep.yml");

  assert.match(
    workflow,
    /github\.event_name == 'workflow_dispatch' && \(github\.event\.inputs\.item_number != '' \|\| github\.event\.inputs\.item_numbers != ''\)\) && format\('clawsweeper-intake-exact-\{0\}'/,
  );
  assert.doesNotMatch(
    workflow,
    /github\.event_name == 'workflow_dispatch' && github\.event\.inputs\.hot_intake == 'true' && \(github\.event\.inputs\.item_number != '' \|\| github\.event\.inputs\.item_numbers != ''\)\) && format\('clawsweeper-intake-exact-\{0\}'/,
  );
});

test("sweep workflow publishes target-scoped state paths", () => {
  const workflow = readWorkflowFixture("sweep.yml");

  assert.match(workflow, /target_slug="\$TARGET_REPO"/);
  assert.match(workflow, /--path "records\/\$\{target_slug\}"/);
  assert.match(workflow, /--path "results\/sweep-status\/\$\{target_slug\}\.json"/);
  assert.doesNotMatch(workflow, /--path records\s*\\/);
  assert.doesNotMatch(workflow, /--path results\/sweep-status\s*\\/);
});

test("sweep planning-started status publish is bounded", () => {
  const workflow = readWorkflowFixture("sweep.yml");
  const block = workflow.slice(
    workflow.indexOf("- name: Publish planning-started status"),
    workflow.indexOf("- id: mode"),
  );

  assert.match(block, /timeout 20s pnpm run repair:publish-main/);
  assert.match(block, /Skipped slow planning-started dashboard publish/);
});

test("review capacity probes use REST actions run listing", () => {
  const sweepWorkflow = readWorkflowFixture("sweep.yml");
  const sweepBlock = sweepWorkflow.slice(
    sweepWorkflow.indexOf("- id: mode"),
    sweepWorkflow.indexOf("- id: select"),
  );
  const commitWorkflow = readWorkflowFixture("commit-review.yml");
  const commitBlock = commitWorkflow.slice(
    commitWorkflow.indexOf("- name: Select commits"),
    commitWorkflow.indexOf('if [ "$ENABLED" = "false" ]'),
  );

  for (const block of [sweepBlock, commitBlock]) {
    assert.match(block, /active_runs_json\(\)/);
    assert.match(block, /actions\/runs\?per_page=100/);
    assert.match(block, /workflowName:\.name/);
    assert.match(block, /displayTitle:\.display_title/);
    assert.doesNotMatch(block, /gh run list/);
  }
});

test("background review capacity reserves expanding matrices and caps broad manual input", () => {
  const workflow = readWorkflowFixture("sweep.yml");
  const modeBlock = workflow.slice(
    workflow.indexOf("- id: mode"),
    workflow.indexOf("- id: select"),
  );
  const commitWorkflow = readWorkflowFixture("commit-review.yml");
  const commitBlock = commitWorkflow.slice(
    commitWorkflow.indexOf("- name: Select commits"),
    commitWorkflow.indexOf('if [ "$ENABLED" = "false" ]'),
  );

  assert.match(modeBlock, /limit review_shards\.hot_intake_default/);
  assert.match(modeBlock, /limit review_shards\.normal_default/);
  assert.match(modeBlock, /lane_shard_cap="\$normal_shards"/);
  assert.match(modeBlock, /lane_shard_cap="\$hot_intake_shards"/);
  assert.match(modeBlock, /Capping broad background review shards/);
  assert.match(commitBlock, /limit review_shards\.hot_intake_default/);
  assert.match(commitBlock, /limit review_shards\.normal_default/);
});

test("github activity workflow coalesces noisy observer runs", () => {
  const workflow = readWorkflowFixture("github-activity.yml");

  assert.match(workflow, /group: >-/);
  assert.match(workflow, /github-activity-\$\{\{ github\.event_name \}\}/);
  assert.match(workflow, /github\.event\.repository\.full_name/);
  assert.match(workflow, /github\.event\.action/);
  assert.match(workflow, /github\.event\.client_payload\.activity\.type/);
  assert.match(workflow, /github\.event\.client_payload\.activity\.action/);
  assert.match(workflow, /cancel-in-progress: true/);
  assert.doesNotMatch(
    workflow,
    /group: github-activity-\$\{\{ github\.event_name \}\}-\$\{\{ github\.run_id \}\}/,
  );
  assert.doesNotMatch(workflow, /github\.event\.issue\.number/);
  assert.doesNotMatch(workflow, /github\.event\.pull_request\.number/);
  assert.doesNotMatch(workflow, /github\.event\.client_payload\.activity\.subject\.number/);
});

test("github activity workflow skips only merged pull request closes", () => {
  const workflow = readWorkflowFixture("github-activity.yml");

  assert.match(
    workflow,
    /!\(github\.event_name == 'pull_request_target' && github\.event\.action == 'closed' && github\.event\.pull_request\.merged == true\)/,
  );
  // Closed-without-merge still notifies: the trigger keeps `closed` and nothing else skips it.
  assert.match(workflow, /pull_request_target:\n    types:[\s\S]*?- closed/);
  assert.equal(workflow.match(/action == 'closed'/g)?.length, 1);
  assert.doesNotMatch(workflow, /merged == false/);
});

test("issue implementation workflow lets job intent choose dispatch capacity", () => {
  const workflow = readWorkflowFixture("repair-issue-implementation-intake.yml");

  assert.match(workflow, /cap_args=\(\)/);
  assert.match(workflow, /--max-live-workers "\$MAX_LIVE_WORKERS"/);
  assert.match(workflow, /"\$\{cap_args\[@\]\}"/);
  assert.doesNotMatch(workflow, /worker-limit issue_implementation/);
});

test("comment router preserves JSON runner inputs for worker dispatch", () => {
  const workflow = readWorkflowFixture("repair-comment-router.yml");

  assert.match(
    workflow,
    /ROUTER_RUNNER: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.runner/,
  );
  assert.match(
    workflow,
    /ROUTER_EXECUTION_RUNNER: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.execution_runner/,
  );
  assert.match(workflow, /runner="\$ROUTER_RUNNER"/);
  assert.match(workflow, /execution_runner="\$ROUTER_EXECUTION_RUNNER"/);
  assert.doesNotMatch(
    workflow,
    /runner="\$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.runner/,
  );
  assert.doesNotMatch(
    workflow,
    /execution_runner="\$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.execution_runner/,
  );
});

test("review prompt asks for concise non-overlapping public review fields", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /Keep user-visible fields non-overlapping/);
  assert.match(
    prompt,
    /Keep `changeSummary`, `workReason`, `bestSolution`, and `securityReview.summary` to one short sentence/,
  );
  assert.match(prompt, /Do not repeat the same sentence across fields/);
});

test("review prompt routes narrow work to an implementation agent without making changelog author work", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /Delegation contract/);
  assert.match(prompt, /workCandidate: "queue_fix_pr"/);
  assert.match(prompt, /implementation-agent job/);
  assert.match(prompt, /service area/);
  assert.match(prompt, /docs\//);
  assert.match(prompt, /changelog entries are maintainer and agent landing work/i);
  assert.match(prompt, /Do not ask the PR author to add one/);
  assert.doesNotMatch(prompt, /missing required changelog\s+entry/);
});

test("review prompt requires post-release provenance search before repair routing", () => {
  const prompt = readFileSync("prompts/review-item.md", "utf8");

  assert.match(prompt, /release, packaging, dependency, or CI-breakage reports/);
  assert.match(prompt, /unique error strings, package names, model IDs/);
  assert.match(prompt, /git log -S/);
  assert.match(prompt, /Do not keep a repair candidate open from stale release evidence/);
});

test("review prompts require reproduction and solution assessment details", () => {
  const itemPrompt = readFileSync("prompts/review-item.md", "utf8");
  const commitPrompt = readFileSync("prompts/review-commit.md", "utf8");

  assert.match(itemPrompt, /Always fill .*`reproductionAssessment`/s);
  assert.match(itemPrompt, /Use `"bug"` only for broken existing behaviour/);
  assert.match(itemPrompt, /requiresNewConfigOption/);
  assert.match(itemPrompt, /automatic bug-fix PR creation/);
  assert.match(itemPrompt, /For all other issue\/PR references, use the full GitHub URL/);
  assert.match(itemPrompt, /Always fill .*`solutionAssessment`/s);
  assert.match(itemPrompt, /do we have a high-confidence way to reproduce the issue\?/);
  assert.match(itemPrompt, /is this the best way to solve the issue\?/);
  assert.match(commitPrompt, /The checkout is current target\s+`main`, not the commit snapshot/);
  assert.match(commitPrompt, /Do we have a high-confidence way to reproduce the issue\?/);
  assert.match(commitPrompt, /Is this the best way to solve the issue\?/);
});

test("commit review workflow settles and reviews from the target's configured branch", () => {
  const workflow = readWorkflowFixture("commit-review.yml");

  assert.match(workflow, /CLAWSWEEPER_COMMIT_REVIEW_SETTLE_SECONDS \|\| '60'/);
  assert.match(workflow, /sleep "\$SETTLE_SECONDS"/);
  // The accepted branch is resolved per target (default refs/heads/main) and
  // threaded through the gate, fetch, and checkout instead of being hardcoded.
  // The CLI takes the repo via --target-repo (same shape as review-provider);
  // a positional arg silently resolves to nothing and breaks the gate.
  assert.match(workflow, /commit-review-ref --target-repo "\$TARGET_REPO"/);
  assert.match(workflow, /BRANCH="\$\{ALLOWED_REF#refs\/heads\/\}"/);
  assert.match(workflow, /Check out target branch/);
  assert.match(workflow, /checkout -B "\$BRANCH" "refs\/remotes\/origin\/\$BRANCH"/);
  assert.doesNotMatch(workflow, /checkout -B main refs\/remotes\/origin\/main/);
  assert.doesNotMatch(workflow, /checkout --detach "\$COMMIT_SHA"/);
});

test("commit finding intake reads reports from the state repo checkout", () => {
  const commitWorkflow = readWorkflowFixture("commit-review.yml");
  const dispatchStart = commitWorkflow.indexOf("- name: Dispatch commit findings to repair lane");
  const dispatchBlock = commitWorkflow.slice(
    dispatchStart,
    commitWorkflow.indexOf("\n      - ", dispatchStart + 1),
  );
  assert.ok(dispatchStart > 0);
  // Commit reports are published to the private state repo's `state` branch,
  // not to this repo (#249).
  assert.match(dispatchBlock, /--report-repo valkyriweb\/clawsweeper-state \\/);
  assert.match(
    dispatchBlock,
    /--report-base-url https:\/\/github\.com\/valkyriweb\/clawsweeper-state\/blob\/state \\/,
  );
  assert.doesNotMatch(dispatchBlock, /github\.repository/);

  // Commit check links point at the same state branch the reports live on.
  const publishCalls = commitWorkflow.split("node dist/commit-sweeper.js publish-check").slice(1);
  assert.equal(publishCalls.length, 2);
  for (const call of publishCalls) {
    const args = call.slice(0, call.indexOf("\n\n"));
    assert.match(args, /--report-repo valkyriweb\/clawsweeper-state \\/);
    assert.match(
      args,
      /--report-base-url https:\/\/github\.com\/valkyriweb\/clawsweeper-state\/blob\/state/,
    );
    assert.doesNotMatch(args, /github\.repository/);
  }

  const intakeWorkflow = readWorkflowFixture("repair-commit-finding-intake.yml");
  const prepareStart = intakeWorkflow.indexOf("- name: Prepare commit finding intake");
  const prepareBlock = intakeWorkflow.slice(
    prepareStart,
    intakeWorkflow.indexOf("pnpm run repair:commit-finding-intake --", prepareStart),
  );
  assert.ok(prepareStart > 0);
  assert.match(prepareBlock, /\$\{CLAWSWEEPER_STATE_DIR:-\}\/\$\{REPORT_PATH\}/);
  assert.match(
    prepareBlock,
    /args\+=\(--report-file "\$\{CLAWSWEEPER_STATE_DIR\}\/\$\{REPORT_PATH\}"\)/,
  );
});

test("sweep target mutation requests use the routed facade", () => {
  const workflow = readWorkflowFixture("sweep.yml");
  assert.doesNotMatch(workflow, /access-mode: mutate$/m);
  assert.match(workflow, /uses: \.\/\.github\/actions\/create-target-token/);
  const eventJob = workflow.split("\n  event-review-apply:\n")[1]?.split("\n  plan:\n")[0] ?? "";
  const eventToken = eventJob.split("id: target-write-token\n")[1]?.split("\n      - ")[0] ?? "";
  assert.match(
    eventToken,
    /access-mode: \$\{\{ steps\.target-read-token\.outputs\.automation-policy == 'review_only' && 'comment' \|\| 'mutate' \}\}/,
  );
  const completion = eventJob.split("- name: Mark re-review complete\n")[1]?.split("\n      - ")[0];
  assert.match(completion ?? "", /GH_TOKEN: \$\{\{ steps\.target-write-token\.outputs\.token \}\}/);
  assert.match(workflow, /target_automation_policy == 'review_only' && 'comment' \|\| 'mutate'/);
  assert.match(workflow, /apply_sync_comments_only == 'true' && 'comment' \|\| 'mutate'/);
});

test("sweep review steps receive the ClawRouter key only in clawrouter mode", () => {
  const workflow = readWorkflowFixture("sweep.yml");
  const keyLine =
    "CLAWROUTER_API_KEY: ${{ vars.CLAWSWEEPER_CODEX_AUTH_MODE == 'clawrouter' && secrets.CLAWROUTER_API_KEY || '' }}";
  for (const step of ["Review exact event item", "Review shard"]) {
    const env = workflow.split(`- name: ${step}\n`)[1]?.split("\n        run: ")[0] ?? "";
    assert.ok(env.includes(keyLine), step);
  }
});

test("sweep review recovery uses explicit failed shard artifacts", () => {
  const workflow = readWorkflowFixture("sweep.yml");

  assert.match(workflow, /- name: Review shard\n\s+id: review-shard\n\s+continue-on-error: true/);
  assert.match(workflow, /- name: Record failed review shard/);
  assert.match(workflow, /steps\.review-shard\.outcome == 'failure'/);
  assert.match(workflow, /name: review-failed-shard-\$\{\{ matrix\.shard \}\}/);
  assert.match(workflow, /pattern: review-failed-shard-\*/);
  assert.match(workflow, /needs\.review\.result != 'skipped'/);
  assert.doesNotMatch(
    workflow,
    /needs\.review\.result == 'failure' \|\| needs\.review\.result == 'cancelled'/,
  );
});

test("sweep dashboard status writes are scoped to the target repository", () => {
  const workflow = readWorkflowFixture("sweep.yml");
  const statusCalls = [...workflow.matchAll(new RegExp("pnpm run status -- \\\\", "g"))];

  assert.ok(statusCalls.length > 0);
  for (const match of statusCalls) {
    const block = workflow.slice(match.index, match.index + 220);
    assert.match(block, /--target-repo /);
  }
});

test("review parser strips environment access caveats from risks", () => {
  const parsed = parseDecision(
    closeDecision({
      risks: [
        "GH_TOKEN was unavailable, so authenticated gh could not be used.",
        "A real product uncertainty remains.",
      ],
    }),
  );
  assert.deepEqual(parsed.risks, ["A real product uncertainty remains."]);
});

test("codex subprocess env strips GitHub and App credentials", () => {
  const originalEnv = { ...process.env };
  try {
    process.env.GH_TOKEN = "gh";
    process.env.GITHUB_TOKEN = "github";
    process.env.COMMIT_SWEEPER_TARGET_GH_TOKEN = "target";
    process.env.CLAWSWEEPER_PROOF_INSPECTION_TOKEN = "codex-target";
    process.env.CLAWSWEEPER_APP_ID = "123";
    process.env.CLAWSWEEPER_APP_PRIVATE_KEY = "private";
    process.env.BERMONT_DIGITAL_CLAWSWEEPER_APP_PRIVATE_KEY = "bermont-private";
    process.env.OPENAI_API_KEY = "openai";
    process.env.CODEX_API_KEY = "codex";

    const env = codexEnv();

    assert.equal(env.GH_TOKEN, undefined);
    assert.equal(env.GITHUB_TOKEN, undefined);
    assert.equal(env.COMMIT_SWEEPER_TARGET_GH_TOKEN, undefined);
    assert.equal(env.CLAWSWEEPER_PROOF_INSPECTION_TOKEN, undefined);
    assert.equal(env.CLAWSWEEPER_APP_ID, undefined);
    assert.equal(env.CLAWSWEEPER_APP_PRIVATE_KEY, undefined);
    assert.equal(env.BERMONT_DIGITAL_CLAWSWEEPER_APP_PRIVATE_KEY, undefined);
    assert.equal(env.OPENAI_API_KEY, undefined);
    assert.equal(env.CODEX_API_KEY, undefined);
    assert.equal(env.GIT_OPTIONAL_LOCKS, "0");
  } finally {
    process.env = originalEnv;
  }
});

test("codex subprocess env can expose an explicit read-only GitHub token", () => {
  const originalEnv = { ...process.env };
  try {
    process.env.GH_TOKEN = "ambient";
    process.env.GITHUB_TOKEN = "github";
    process.env.COMMIT_SWEEPER_TARGET_GH_TOKEN = "hidden";
    process.env.CLAWSWEEPER_PROOF_INSPECTION_TOKEN = "hidden-codex";

    const env = codexEnv({ ghToken: "target-read" });

    assert.equal(env.GH_TOKEN, "target-read");
    assert.equal(env.GITHUB_TOKEN, undefined);
    assert.equal(env.COMMIT_SWEEPER_TARGET_GH_TOKEN, undefined);
    assert.equal(env.CLAWSWEEPER_PROOF_INSPECTION_TOKEN, undefined);
    assert.equal(env.GIT_OPTIONAL_LOCKS, "0");
  } finally {
    process.env = originalEnv;
  }
});

test("related title search terms keep issue-specific words", () => {
  assert.deepEqual(
    relatedTitleSearchTerms(
      "Feature: message:before_send hook to enable content-quality fallback gating",
    ),
    ["message", "before_send", "hook", "enable", "content-quality", "fallback"],
  );
});
test("audit detects live/local state drift and unsafe proposed records", () => {
  const result = auditFromSnapshot({
    openItems: [
      item({ number: 1, title: "tracked open" }),
      item({ number: 2, title: "missing open" }),
      item({ number: 3, title: "reopened archived" }),
    ],
    itemRecords: [
      auditRecord(1),
      auditRecord(4),
      auditRecord(5),
      auditRecord(6, {
        labels: ["security"],
        decision: "close",
        closeReason: "implemented_on_main",
        action: "proposed_close",
      }),
      auditRecord(7, { reviewStatus: "stale_local_checkout_blocked" }),
    ],
    closedRecords: [
      auditRecord(3, { location: "closed", path: "closed/3.md" }),
      auditRecord(5, { location: "closed", path: "closed/5.md" }),
      auditRecord(8, {
        location: "closed",
        path: "closed/8.md",
        labels: ["security"],
        action: "proposed_close",
      }),
    ],
    scanComplete: true,
    pagesScanned: 1,
    generatedAt: "2026-04-26T00:00:00.000Z",
  });

  assert.equal(result.counts.missingOpen, 1);
  assert.equal(result.counts.missingEligibleOpen, 1);
  assert.equal(result.counts.missingMaintainerOpen, 0);
  assert.equal(result.counts.missingProtectedOpen, 0);
  assert.equal(result.counts.missingRecentOpen, 0);
  assert.equal(result.findings.missingOpen[0].number, 2);
  assert.equal(result.findings.missingOpen[0].missingReason, "eligible");
  assert.equal(result.findings.missingEligibleOpen[0].number, 2);
  assert.equal(result.counts.openArchived, 1);
  assert.equal(result.findings.openArchived[0].closedPath, "closed/3.md");
  assert.equal(result.counts.staleItemRecords, 4);
  assert.equal(result.counts.duplicateRecords, 1);
  assert.equal(result.counts.protectedProposed, 1);
  assert.equal(result.findings.protectedProposed[0].number, 6);
  assert.equal(result.counts.staleReviews, 1);
});

test("audit classifies missing open records by actionable reason", () => {
  const base = {
    itemRecords: [],
    closedRecords: [],
    scanComplete: true,
    pagesScanned: 1,
    generatedAt: "2026-04-26T12:00:00.000Z",
  };
  const expectedQueueLag = auditFromSnapshot({
    ...base,
    openItems: [
      item({ number: 1, authorAssociation: "MEMBER" }),
      item({ number: 2, labels: ["beta-blocker"] }),
      item({
        number: 3,
        createdAt: "2026-04-26T11:30:00.000Z",
        updatedAt: "2026-04-26T11:30:00.000Z",
      }),
    ],
  });

  assert.equal(expectedQueueLag.counts.missingOpen, 3);
  assert.equal(expectedQueueLag.counts.missingEligibleOpen, 0);
  assert.equal(expectedQueueLag.counts.missingMaintainerOpen, 1);
  assert.equal(expectedQueueLag.counts.missingProtectedOpen, 1);
  assert.equal(expectedQueueLag.counts.missingRecentOpen, 1);
  assert.deepEqual(
    expectedQueueLag.findings.missingOpen.map((finding) => finding.missingReason),
    ["maintainer_authored", "protected_label", "recently_created"],
  );
  assert.equal(auditHasStrictFailures(expectedQueueLag), false);

  const actionableDrift = auditFromSnapshot({
    ...base,
    openItems: [item({ number: 4, createdAt: "2026-04-24T00:00:00.000Z" })],
  });

  assert.equal(actionableDrift.counts.missingEligibleOpen, 1);
  assert.equal(actionableDrift.findings.missingEligibleOpen[0].missingReason, "eligible");
  assert.equal(auditHasStrictFailures(actionableDrift), true);
});

test("audit health section summarizes strict status and actionable findings", () => {
  const result = auditFromSnapshot({
    openItems: [
      item({
        number: 10,
        title: "eligible missing",
        createdAt: "2026-04-24T00:00:00.000Z",
      }),
      item({ number: 11, title: "reopened archived" }),
      item({ number: 14, title: "stale open review" }),
    ],
    itemRecords: [
      auditRecord(12, { title: "stale local" }),
      auditRecord(13, {
        title: "protected close",
        labels: ["security"],
        action: "proposed_close",
      }),
      auditRecord(14, {
        title: "stale open review",
        currentState: "open",
        reviewStatus: "stale_reopened",
      }),
    ],
    closedRecords: [auditRecord(11, { location: "closed", path: "closed/11.md" })],
    scanComplete: true,
    pagesScanned: 1,
    generatedAt: "2026-04-26T12:00:00.000Z",
  });
  const section = auditHealthSection(result);

  assert.match(section, /### Audit Health/);
  assert.match(section, /<!-- clawsweeper-audit:openclaw-openclaw:start -->/);
  assert.match(
    section,
    /Repository: \[openclaw\/openclaw\]\(https:\/\/github\.com\/openclaw\/openclaw\)/,
  );
  assert.match(section, /Status: \*\*Action needed\*\*/);
  assert.match(section, /Targeted review input: `10,11,14`/);
  assert.match(section, /\| Missing eligible open records \| 1 \|/);
  assert.match(section, /\[#10\]\(https:\/\/github\.com\/openclaw\/openclaw\/issues\/10\)/);
  assert.match(section, /Missing eligible open/);
  assert.match(section, /\[#13\]\(https:\/\/github\.com\/openclaw\/openclaw\/issues\/13\)/);
  assert.match(section, /Protected proposed close/);
  assert.match(section, /\[#11\]\(https:\/\/github\.com\/openclaw\/openclaw\/issues\/11\)/);
  assert.match(section, /Open archived/);
  assert.doesNotMatch(section, /\[#12\]\(https:\/\/github\.com\/openclaw\/openclaw\/issues\/12\)/);
});

test("audit defers stale item drift until the open scan is complete", () => {
  const result = auditFromSnapshot({
    openItems: [item({ number: 1 })],
    itemRecords: [auditRecord(1), auditRecord(2)],
    closedRecords: [],
    scanComplete: false,
    pagesScanned: 1,
    generatedAt: "2026-04-26T00:00:00.000Z",
  });

  assert.equal(result.scan.complete, false);
  assert.equal(result.counts.staleItemRecords, 0);
  assert.deepEqual(result.findings.staleItemRecords, []);
});

test("recently closed dashboard rows link items and archived reports", () => {
  const rows = formatRecentClosedRows([
    {
      repo: "openclaw/clawhub",
      number: 42,
      kind: "pull_request",
      title: "Fix pipe | title",
      closeReason: "implemented_on_main",
      appliedAt: "2026-04-26T20:00:00.000Z",
      reportPath: "closed/42.md",
    },
  ]);

  assert.match(rows, /\[#42\]\(https:\/\/github\.com\/openclaw\/clawhub\/pull\/42\)/);
  assert.match(
    rows,
    /\[closed\/42\.md\]\(https:\/\/github\.com\/openclaw\/clawsweeper\/blob\/main\/closed\/42\.md\)/,
  );
  assert.match(rows, /Fix pipe \\| title/);
  assert.match(rows, /already implemented on main/);
  assert.match(rows, /Apr 26, 2026, 20:00 UTC/);
});

test("recently closed dashboard rows include reconciled external closes", () => {
  const markdown = reportFrontMatter({
    current_state: "closed",
    current_item_closed_at: "2026-04-28T08:15:03.000Z",
    reconciled_at: "2026-04-28T08:18:02.202Z",
    action_taken: "kept_open",
  });
  const rows = formatRecentClosedRows([
    {
      repo: "openclaw/openclaw",
      number: 73370,
      kind: "issue",
      title: "Externally closed item",
      closeReason: "closed externally after review",
      closedAt: dashboardClosedAt(markdown),
      appliedAt: undefined,
      reportPath: "records/openclaw-openclaw/closed/73370.md",
    },
  ]);

  assert.equal(dashboardClosedAt(markdown), "2026-04-28T08:15:03.000Z");
  assert.equal(
    dashboardClosedAt(
      reportFrontMatter({
        current_state: "closed",
        reconciled_at: "2026-04-28T08:18:02.202Z",
        action_taken: "kept_open",
      }),
    ),
    "2026-04-28T08:18:02.202Z",
  );
  assert.match(rows, /closed externally after review/);
  assert.match(rows, /Apr 28, 2026, 08:15 UTC/);
});

test("GitHub retry classifier distinguishes throttle and transient failures", () => {
  const throttled = new Error("API rate limit exceeded for user ID 1");
  assert.equal(ghRetryKind(throttled), "throttle");
  assert.equal(shouldRetryGh(throttled), true);

  const eof = Object.assign(new Error("Command failed: gh api repos/openclaw/openclaw/issues"), {
    stderr: 'Get "https://api.github.com/repos/openclaw/openclaw/issues?page=54": unexpected EOF\n',
  });
  assert.equal(ghRetryKind(eof), "transient");
  assert.equal(shouldRetryGh(eof), true);

  const connectionReset = new Error(
    "Post https://api.github.com/graphql: read: connection reset by peer",
  );
  assert.equal(ghRetryKind(connectionReset), "transient");

  const badGateway = Object.assign(new Error("gh: HTTP 502: Bad Gateway"), { stderr: "" });
  assert.equal(ghRetryKind(badGateway), "transient");

  const dispatchServerError = Object.assign(
    new Error(
      "could not create workflow dispatch event: HTTP 500: Failed to run workflow dispatch",
    ),
    { stderr: "" },
  );
  assert.equal(ghRetryKind(dispatchServerError), "transient");

  const htmlInsteadOfJson = Object.assign(
    new Error("Command failed: gh api repos/openclaw/openclaw/issues?page=47"),
    { stderr: "invalid character '<' looking for beginning of value\n" },
  );
  assert.equal(ghRetryKind(htmlInsteadOfJson), "transient");

  const authFailure = Object.assign(new Error("gh: HTTP 401: Bad credentials"), {
    stderr: "Bad credentials",
  });
  assert.equal(ghRetryKind(authFailure), "none");
  assert.equal(shouldRetryGh(authFailure), false);

  const authFailureForIssue502 = Object.assign(
    new Error("Command failed: gh api repos/openclaw/openclaw/issues/502/comments"),
    { stderr: "gh: HTTP 401: Bad credentials" },
  );
  assert.equal(ghRetryKind(authFailureForIssue502), "none");
});

test("GitHub not found errors are recognizable non-retryable lookup misses", () => {
  const error = new Error(
    "Command failed: gh api repos/openclaw/openclaw/pulls/228\nHTTP 404: Not Found",
  );
  assert.equal(isGitHubNotFoundError(error), true);
  assert.equal(shouldRetryGh(error), false);
});

test("GitHub commit PR lookup 422 misses do not fail implemented-on-main reviews", () => {
  const error = new Error(
    "Command failed: gh api repos/leo-labs-ai/pi-mono/commits/c5831df6f1e3f7a2bc7e7ad61fb53669840c438a/pulls\ngh: No commit found for SHA: c5831df6f1e3f7a2bc7e7ad61fb53669840c438a (HTTP 422)",
  );

  assert.equal(isGitHubCommitPullLookupMiss(error), true);
  assert.equal(shouldRetryGh(error), false);
});

test("closing pull request references preserve fork repository identity", () => {
  assert.deepEqual(
    closingPullRequestReferenceTarget(
      {
        number: 228,
        repository: {
          owner: { login: "BingqingLyu" },
          name: "openclaw",
        },
      },
      "openclaw/openclaw",
    ),
    { repo: "BingqingLyu/openclaw", number: 228 },
  );
  assert.deepEqual(closingPullRequestReferenceTarget({ number: 40756 }, "openclaw/openclaw"), {
    repo: "openclaw/openclaw",
    number: 40756,
  });
  assert.equal(closingPullRequestReferenceTarget({ number: "228" }, "openclaw/openclaw"), null);
});

test("GitHub requires-authentication write errors are recognizable apply skips", () => {
  const error = Object.assign(
    new Error("Command failed: gh api repos/openclaw/openclaw/issues/74425/comments"),
    {
      stdout:
        '{\n  "message": "Requires authentication",\n  "documentation_url": "https://docs.github.com/rest",\n  "status": "401"\n}',
      stderr: "gh: Requires authentication (HTTP 401)\n",
    },
  );
  assert.equal(isGitHubRequiresAuthenticationError(error), true);
  assert.equal(shouldRetryGh(error), false);
});

test("locked conversation failures are non-retryable but recognizable apply skips", () => {
  const locked = Object.assign(
    new Error("Command failed: gh api repos/openclaw/openclaw/issues/40088/comments"),
    {
      stdout:
        '{"message":"Unable to create comment because issue is locked.","documentation_url":"https://docs.github.com/articles/locking-conversations/","status":"403"}',
      stderr: "gh: Unable to create comment because issue is locked. (HTTP 403)\n",
    },
  );

  assert.equal(ghRetryKind(locked), "none");
  assert.equal(isLockedConversationCommentError(locked), true);
  assert.equal(
    lockedConversationApplyReason({ locked: true, activeLockReason: "resolved" }),
    "conversation is locked (resolved)",
  );
  assert.equal(lockedConversationApplyReason({ locked: false, activeLockReason: null }), null);
});

test("safeOutputTail tolerates missing process output", () => {
  assert.equal(safeOutputTail(undefined), "");
  assert.equal(safeOutputTail(null), "");
  assert.equal(safeOutputTail("abcdef", 3), "def");
});

test("renderEvidenceEntry fences multi-line detail and keeps single-line detail inline", () => {
  const mainSha = "0000000000000000000000000000000000000000";

  // Single-line detail: unchanged inline form.
  const singleLine = renderEvidenceEntry(
    {
      label: "failure reason",
      detail: "Codex exited with status 1",
      file: null,
      line: null,
      command: null,
      sha: null,
    },
    mainSha,
  );
  assert.equal(singleLine, "- **failure reason:** Codex exited with status 1");

  // Multi-line detail (e.g. Codex stderr JSON): fenced code block under the label.
  const multiLineDetail = [
    '{"type":"error","code":"unsupported_value","message":"Unsupported value:',
    " 'minimal' is not supported with the 'gpt-5.5-codex-1p-codexswic-ev3' model.",
    " Supported values are: 'none', 'low', 'medium', 'high', and 'xhigh'.\"}",
  ].join("\n");
  const multiLine = renderEvidenceEntry(
    {
      label: "codex failure detail",
      detail: multiLineDetail,
      file: null,
      line: null,
      command: null,
      sha: null,
    },
    mainSha,
  );
  const lines = multiLine.split("\n");
  assert.equal(lines[0], "- **codex failure detail:**");
  assert.equal(lines[1], "");
  assert.equal(lines[2], "  ```");
  assert.equal(lines[lines.length - 1], "  ```");
  // Every body line is indented under the list item.
  for (let i = 3; i < lines.length - 1; i++) {
    assert.ok(lines[i].startsWith("  "), `line ${i} not indented: ${JSON.stringify(lines[i])}`);
  }
  // No raw newline collides with the surrounding list (the second source line
  // shows up indented, not flush-left).
  assert.ok(
    multiLine.includes("   'minimal' is not supported"),
    "second stderr line should be indented under the list item",
  );
  // Trailing fields still render below the code block.
  const withTrailing = renderEvidenceEntry(
    {
      label: "codex failure detail",
      detail: multiLineDetail,
      file: null,
      line: null,
      command: "codex exec --model gpt-6.2-sol",
      sha: null,
    },
    mainSha,
  );
  assert.ok(
    withTrailing.endsWith("  - command: `codex exec --model gpt-6.2-sol`"),
    `trailing command line missing: ${JSON.stringify(withTrailing.split("\n").slice(-3))}`,
  );
});

test("reviewFailureReasonForSummary classifies success / timeout / other Codex outcomes", () => {
  assert.equal(reviewFailureReasonForSummary("Close the issue: implemented on main."), "none");
  assert.equal(reviewFailureReasonForSummary("Codex review failed: timeout (exit 1)."), "timeout");
  assert.equal(reviewFailureReasonForSummary("Codex review failed: timeout."), "timeout");
  assert.equal(
    reviewFailureReasonForSummary("Codex review failed: invalid structured output."),
    "other",
  );
  assert.equal(
    reviewFailureReasonForSummary("Codex review failed: codex execution failed."),
    "other",
  );
  // Claude-prefixed summaries (post slice-6 claude-bridge flip) classify the same way.
  assert.equal(reviewFailureReasonForSummary("Claude review failed: timeout."), "timeout");
  assert.equal(
    reviewFailureReasonForSummary("Claude review failed: claude execution failed."),
    "other",
  );
  assert.equal(
    reviewFailureReasonForSummary("Claude review failed: invalid structured output."),
    "other",
  );
  // Claude Code (CLI) and Pi providers must also classify correctly, otherwise
  // their failure summaries get treated as `none` (successful review) by
  // downstream callers like `markdownFor` — a real regression caught during
  // PR #69 review. Keep these in sync with `reviewProviderLabel`.
  assert.equal(
    reviewFailureReasonForSummary("Claude Code review failed: timeout (exit 1)."),
    "timeout",
  );
  assert.equal(
    reviewFailureReasonForSummary("Claude Code review failed: claude execution failed."),
    "other",
  );
  assert.equal(reviewFailureReasonForSummary("Pi review failed: timeout."), "timeout");
  assert.equal(
    reviewFailureReasonForSummary("Pi review failed: pi execution failed (exit 1)."),
    "other",
  );
  // Negative: a non-failure summary that happens to start with a provider
  // name must NOT classify as a failure (regex anchored on `review failed`).
  assert.equal(
    reviewFailureReasonForSummary("Claude Code reviewed this PR and approved it."),
    "none",
  );
  assert.equal(reviewFailureReasonForSummary("Pi reviewed the changes successfully."), "none");
});

test("codexFailureDecision brands failure summary by provider", () => {
  const codexDecision = codexFailureDecision("codex", 1, "spawnSync codex ETIMEDOUT");
  assert.equal(codexDecision.summary, "Codex review failed: timeout (exit 1).");
  assert.equal(codexDecision.decision, "keep_open");
  assert.equal(
    codexDecision.bestSolution,
    "Retry the Codex review after fixing the execution failure.",
  );
  assert.equal(
    codexDecision.likelyOwners[0]?.reason,
    "Codex failed before it could trace repository history.",
  );
  assert.equal(
    codexDecision.securityReview.summary,
    "Security review did not run because the Codex review failed before completion.",
  );
  assert.ok(
    codexDecision.evidence.some((entry) => entry.label === "codex failure detail"),
    "codex failure detail evidence label missing",
  );

  const claudeDecision = codexFailureDecision(
    "claude-bridge",
    null,
    "Claude review failed for #4: bridge HTTP 502 Bad Gateway",
  );
  assert.equal(claudeDecision.summary, "Claude review failed: claude execution failed.");
  assert.equal(
    claudeDecision.bestSolution,
    "Retry the Claude review after fixing the execution failure.",
  );
  assert.equal(
    claudeDecision.likelyOwners[0]?.reason,
    "Claude failed before it could trace repository history.",
  );
  assert.equal(
    claudeDecision.securityReview.summary,
    "Security review did not run because the Claude review failed before completion.",
  );
  assert.equal(
    claudeDecision.realBehaviorProof.summary,
    "Real behavior proof was not assessed because the Claude review failed.",
  );
  assert.equal(
    claudeDecision.telegramVisibleProof.summary,
    "Telegram visible proof was not assessed because the Claude review failed.",
  );
  assert.ok(
    claudeDecision.evidence.some((entry) => entry.label === "claude failure detail"),
    "claude failure detail evidence label missing",
  );
  assert.ok(
    claudeDecision.evidence.some((entry) => entry.label === "claude stdout"),
    "claude stdout evidence label missing",
  );

  const truncatedClaudeDecision = codexFailureDecision(
    "claude-bridge",
    null,
    "Claude review failed for #24: output truncated after max_tokens=32768 (stop_reason=max_tokens)",
  );
  assert.equal(truncatedClaudeDecision.summary, "Claude review failed: output truncation.");
  assert.ok(
    truncatedClaudeDecision.evidence.some(
      (entry) => entry.label === "failure reason" && entry.detail === "output truncation",
    ),
    "output truncation failure reason evidence missing",
  );

  // Negative regression: a non-truncation provider/bridge error that merely
  // mentions the `max_tokens` field name must not classify as truncation,
  // otherwise a config validation failure would be silently retried with a
  // higher cap that the API has already rejected.
  const invalidMaxTokensDecision = codexFailureDecision(
    "claude-bridge",
    null,
    "Claude review failed for #99: bridge HTTP 400 Invalid max_tokens: 16384 exceeds model maximum",
  );
  assert.notEqual(
    invalidMaxTokensDecision.summary,
    "Claude review failed: output truncation.",
    "non-truncation bridge error mentioning max_tokens must not classify as truncation",
  );
  assert.equal(invalidMaxTokensDecision.summary, "Claude review failed: claude execution failed.");
  assert.ok(
    invalidMaxTokensDecision.evidence.some(
      (entry) => entry.label === "failure reason" && entry.detail === "claude execution failed",
    ),
    "non-truncation failures must surface claude execution failed reason",
  );

  // Claude Code provider (CLI route) — distinct label + slug so triage
  // doesn't confuse it with the bridge-direct provider or with codex.
  const claudeCodeDecision = codexFailureDecision(
    "claude-code",
    1,
    "Claude review failed for #21 with exit 1.\nSessionEnd hook failed.",
  );
  assert.equal(
    claudeCodeDecision.summary,
    "Claude Code review failed: claude execution failed (exit 1).",
  );
  assert.equal(
    claudeCodeDecision.bestSolution,
    "Retry the Claude Code review after fixing the execution failure.",
  );
  assert.equal(
    claudeCodeDecision.likelyOwners[0]?.reason,
    "Claude Code failed before it could trace repository history.",
  );
  assert.equal(
    claudeCodeDecision.securityReview.summary,
    "Security review did not run because the Claude Code review failed before completion.",
  );
  assert.ok(
    claudeCodeDecision.evidence.some((entry) => entry.label === "claude-code failure detail"),
    "claude-code failure detail evidence label missing",
  );
  assert.ok(
    claudeCodeDecision.evidence.some((entry) => entry.label === "claude-code stdout"),
    "claude-code stdout evidence label missing",
  );

  // Pi provider — distinct label + slug.
  const piDecision = codexFailureDecision("pi", 1, "pi review failed: bridge timeout");
  assert.equal(piDecision.summary, "Pi review failed: pi execution failed (exit 1).");
  assert.equal(piDecision.bestSolution, "Retry the Pi review after fixing the execution failure.");
  assert.equal(
    piDecision.likelyOwners[0]?.reason,
    "Pi failed before it could trace repository history.",
  );
  assert.ok(
    piDecision.evidence.some((entry) => entry.label === "pi failure detail"),
    "pi failure detail evidence label missing",
  );
});

test("shouldEscalateCodexTimeout escalates exactly once after a timeout", () => {
  // No prior review → don't escalate.
  assert.equal(shouldEscalateCodexTimeout(null), false);
  assert.equal(shouldEscalateCodexTimeout(undefined), false);
  // Prior success → don't escalate.
  assert.equal(
    shouldEscalateCodexTimeout({
      reviewStatus: "complete",
      reviewFailureReason: "none",
      reviewTimeoutEscalated: false,
    }),
    false,
  );
  // Prior non-timeout failure → don't escalate.
  assert.equal(
    shouldEscalateCodexTimeout({
      reviewStatus: "failed",
      reviewFailureReason: "other",
      reviewTimeoutEscalated: false,
    }),
    false,
  );
  // Prior timeout, not yet escalated → escalate.
  assert.equal(
    shouldEscalateCodexTimeout({
      reviewStatus: "failed",
      reviewFailureReason: "timeout",
      reviewTimeoutEscalated: false,
    }),
    true,
  );
  // Prior timeout, already escalated → don't escalate again.
  assert.equal(
    shouldEscalateCodexTimeout({
      reviewStatus: "failed",
      reviewFailureReason: "timeout",
      reviewTimeoutEscalated: true,
    }),
    false,
  );
  // Missing reason on old records → don't escalate (additive field; old records self-heal).
  assert.equal(
    shouldEscalateCodexTimeout({
      reviewStatus: "failed",
      reviewFailureReason: undefined,
      reviewTimeoutEscalated: false,
    }),
    false,
  );
});

test("nextReviewTimeoutEscalated stays sticky on failure and clears on success", () => {
  // Success clears the flag, even if prior was escalated.
  assert.equal(
    nextReviewTimeoutEscalated({
      prior: { reviewTimeoutEscalated: true } as never,
      ranAtEscalatedCap: true,
      failureReason: "none",
    }),
    false,
  );
  // First timeout at default cap: not yet escalated.
  assert.equal(
    nextReviewTimeoutEscalated({ prior: null, ranAtEscalatedCap: false, failureReason: "timeout" }),
    false,
  );
  // Second sweep, ran at escalated cap, timed out again: flag set.
  assert.equal(
    nextReviewTimeoutEscalated({
      prior: { reviewTimeoutEscalated: false } as never,
      ranAtEscalatedCap: true,
      failureReason: "timeout",
    }),
    true,
  );
  // Third sweep on a stuck item: prior was escalated, current ran at default — stays escalated.
  assert.equal(
    nextReviewTimeoutEscalated({
      prior: { reviewTimeoutEscalated: true } as never,
      ranAtEscalatedCap: false,
      failureReason: "timeout",
    }),
    true,
  );
  // Non-timeout failure preserves the prior escalated bit (avoids accidental re-escalation later).
  assert.equal(
    nextReviewTimeoutEscalated({
      prior: { reviewTimeoutEscalated: true } as never,
      ranAtEscalatedCap: false,
      failureReason: "other",
    }),
    true,
  );
});

test("renderReviewTimeoutComment describes recovery instead of asking for manual retry", () => {
  const body = renderReviewTimeoutComment({
    number: 42,
    elapsedMs: 600_123,
    timeoutMs: 600_000,
    provider: "codex",
    model: "gpt-6.2-sol",
    reasoningEffort: "high",
  });

  assert.match(body, /Codex review timed out after 600s \(cap 600s\)\./);
  assert.match(body, /workflow recovery lane or the next eligible sweep can retry/i);
  assert.match(body, /<!-- clawsweeper-review-timeout item=42 -->/);
  assert.doesNotMatch(body, /No automated retry is queued/);
});

test("effectiveCodexTimeoutMs picks base cap by default and the escalated cap once after a timeout", () => {
  const baseTimeoutMs = 600_000;
  // No prior review → base cap.
  const fresh = effectiveCodexTimeoutMs({ baseTimeoutMs, prior: null });
  assert.equal(fresh.timeoutMs, baseTimeoutMs);
  assert.equal(fresh.escalated, false);
  // Prior timeout, not yet escalated → escalated cap (1200s default).
  const escalated = effectiveCodexTimeoutMs({
    baseTimeoutMs,
    prior: {
      reviewStatus: "failed",
      reviewFailureReason: "timeout",
      reviewTimeoutEscalated: false,
    },
  });
  assert.equal(escalated.timeoutMs, REVIEW_TIMEOUT_ESCALATED_MS);
  assert.equal(escalated.escalated, true);
  // Prior timeout, already escalated → back to base cap (no further escalation).
  const stuck = effectiveCodexTimeoutMs({
    baseTimeoutMs,
    prior: {
      reviewStatus: "failed",
      reviewFailureReason: "timeout",
      reviewTimeoutEscalated: true,
    },
  });
  assert.equal(stuck.timeoutMs, baseTimeoutMs);
  assert.equal(stuck.escalated, false);
  // Explicit escalatedTimeoutMs honored.
  const custom = effectiveCodexTimeoutMs({
    baseTimeoutMs,
    escalatedTimeoutMs: 900_000,
    prior: {
      reviewStatus: "failed",
      reviewFailureReason: "timeout",
      reviewTimeoutEscalated: false,
    },
  });
  assert.equal(custom.timeoutMs, 900_000);
  assert.equal(custom.escalated, true);
});

test("codexStartupTimeoutMs defaults to the production startup watchdog and accepts test override", () => {
  const original = process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
  try {
    delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    assert.equal(codexStartupTimeoutMs(), CODEX_STARTUP_TIMEOUT_MS);
    process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "75";
    assert.equal(codexStartupTimeoutMs(), 75);
    process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = "0";
    assert.equal(codexStartupTimeoutMs(), CODEX_STARTUP_TIMEOUT_MS);
  } finally {
    if (original === undefined) delete process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS;
    else process.env.CLAWSWEEPER_CODEX_STARTUP_TIMEOUT_MS = original;
  }
});

test("reviewInactivityTimeoutMs defaults to the production inactivity watchdog and accepts test override", () => {
  const original = process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
  try {
    delete process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
    assert.equal(reviewInactivityTimeoutMs(), REVIEW_INACTIVITY_TIMEOUT_MS);
    process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "1234";
    assert.equal(reviewInactivityTimeoutMs(), 1234);
    process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "0";
    assert.equal(reviewInactivityTimeoutMs(), REVIEW_INACTIVITY_TIMEOUT_MS);
    process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = "not-a-number";
    assert.equal(reviewInactivityTimeoutMs(), REVIEW_INACTIVITY_TIMEOUT_MS);
  } finally {
    if (original === undefined) delete process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS;
    else process.env.CLAWSWEEPER_REVIEW_INACTIVITY_MS = original;
  }
});

test("reviewMaxTotalMs prefers an explicit override and otherwise floors at the per-item budget", () => {
  const original = process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
  try {
    delete process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
    // No override: generous default, never below the caller's per-item budget.
    assert.equal(reviewMaxTotalMs(600_000), REVIEW_MAX_TOTAL_MS);
    assert.equal(reviewMaxTotalMs(REVIEW_MAX_TOTAL_MS + 60_000), REVIEW_MAX_TOTAL_MS + 60_000);
    // Explicit override wins exactly.
    process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "4321";
    assert.equal(reviewMaxTotalMs(600_000), 4321);
    // Invalid / non-positive override falls back to the floored default.
    process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "nope";
    assert.equal(reviewMaxTotalMs(600_000), REVIEW_MAX_TOTAL_MS);
    process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = "0";
    assert.equal(reviewMaxTotalMs(600_000), REVIEW_MAX_TOTAL_MS);
  } finally {
    if (original === undefined) delete process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS;
    else process.env.CLAWSWEEPER_REVIEW_MAX_TOTAL_MS = original;
  }
});

function claudeOptionsForTest(
  overrides: Partial<Parameters<typeof runClaude>[0]> = {},
): Parameters<typeof runClaude>[0] {
  return {
    item: { number: 7, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "claude-sonnet-4-5-20250929",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "claude-review-")),
    prompt: "Pretend review prompt body for unit tests.",
    bridgeUrl: "http://127.0.0.1:9100",
    ...overrides,
  };
}

test("runClaude POSTs forced-tool-use, persists the response, and returns a parsed Decision", () => {
  const expected = closeDecision();
  let capturedUrl = "";
  let capturedBody: unknown = null;
  const stubPost: ClaudeBridgePostFn = ({ url, body }) => {
    capturedUrl = url;
    capturedBody = body;
    return {
      status: 200,
      body: JSON.stringify({
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-4-5-20250929",
        stop_reason: "tool_use",
        usage: {
          input_tokens: 10,
          cache_creation_input_tokens: 20,
          cache_read_input_tokens: 30,
          output_tokens: 4,
        },
        content: [
          {
            type: "tool_use",
            id: "toolu_test",
            name: "submit_decision",
            input: expected,
          },
        ],
      }),
    };
  };
  const options = claudeOptionsForTest({
    item: { number: 7, repo: "valkyriweb/clawsweeper" } as never,
    postFn: stubPost,
  });
  const oldRunId = process.env.GITHUB_RUN_ID;
  const oldRepository = process.env.GITHUB_REPOSITORY;
  delete process.env.GITHUB_RUN_ID;
  delete process.env.GITHUB_REPOSITORY;
  let decision: ReturnType<typeof runClaude> | undefined;
  try {
    decision = runClaude(options);
  } finally {
    if (oldRunId === undefined) delete process.env.GITHUB_RUN_ID;
    else process.env.GITHUB_RUN_ID = oldRunId;
    if (oldRepository === undefined) delete process.env.GITHUB_REPOSITORY;
    else process.env.GITHUB_REPOSITORY = oldRepository;
  }
  assert.ok(decision);
  assert.equal(decision.decision, expected.decision);
  assert.equal(decision.closeReason, expected.closeReason);
  assert.deepEqual(decision.likelyOwners, expected.likelyOwners);
  // Routes to /source/clawsweeper-review so Opik spans get the source tag.
  assert.match(capturedUrl, /\/source\/clawsweeper-review\/v1\/messages$/);
  const sentBody = capturedBody as {
    model: string;
    tools: Array<{ name: string; input_schema: { type: string } }>;
    tool_choice: { type: string; name?: string };
    metadata: { user_id: string };
  };
  assert.equal(sentBody.tools[0]?.name, "submit_decision");
  assert.equal(sentBody.tools[0]?.input_schema.type, "object");
  // tool_choice: "auto" is required when adaptive thinking is enabled — Anthropic
  // rejects forced tool_choice + thinking. Sonnet 4.6 still reliably calls
  // `submit_decision` because it is the only tool registered and the system
  // prompt demands one call.
  assert.deepEqual(sentBody.tool_choice, { type: "auto" });
  assert.equal(sentBody.metadata.user_id, "clawsweeper-#7");
  // Response is persisted next to the prompt for debug ergonomics.
  assert.equal(existsSync(join(options.workDir, "7.claude-response.json")), true);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].provider, "anthropic");
  assert.equal(usageEvents[0].model, "claude-sonnet-4-5-20250929");
  assert.equal(usageEvents[0].session_id, "local:clawsweeper-review:valkyriweb/clawsweeper:7");
  assert.equal(usageEvents[0].status, "success");
  assert.deepEqual(usageEvents[0].tokens, {
    input: 10,
    cache_read: 30,
    cache_creation: 20,
    output: 4,
    reasoning_output: 0,
    total: 64,
  });
});

test("runClaude retries once with a higher cap when Claude stops at max_tokens", () => {
  const expected = closeDecision();
  const requests: Array<{ max_tokens?: number }> = [];
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    requests.push(body as { max_tokens?: number });
    if (requests.length === 1) {
      return {
        status: 200,
        body: JSON.stringify({
          id: "msg_truncated",
          type: "message",
          stop_reason: "max_tokens",
          usage: { input_tokens: 10, output_tokens: 16_384, total_tokens: 16_394 },
          content: [{ type: "text", text: "partial review" }],
        }),
      };
    }
    return {
      status: 200,
      body: JSON.stringify({
        id: "msg_retry",
        type: "message",
        stop_reason: "tool_use",
        usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
        content: [{ type: "tool_use", name: "submit_decision", input: expected }],
      }),
    };
  };
  const oldFirstCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  const oldRetryCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  const options = claudeOptionsForTest({ item: { number: 23 } as never, postFn: stubPost });
  let decision: ReturnType<typeof runClaude> | undefined;
  try {
    decision = runClaude(options);
  } finally {
    if (oldFirstCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS = oldFirstCap;
    if (oldRetryCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS = oldRetryCap;
  }

  assert.equal(decision?.decision, expected.decision);
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.max_tokens, 16_384);
  assert.equal(requests[1]?.max_tokens, 32_768);
  assert.equal(
    JSON.parse(readFileSync(join(options.workDir, "23.claude-response.json"), "utf8")).id,
    "msg_retry",
  );
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].status, "success");
  assert.deepEqual(usageEvents[0].tokens, {
    input: 10,
    cache_read: 0,
    cache_creation: 0,
    output: 20,
    reasoning_output: 0,
    total: 30,
  });
});

test("runClaude reports exhausted max_tokens responses as output truncation", () => {
  const requests: Array<{ max_tokens?: number }> = [];
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    requests.push(body as { max_tokens?: number });
    return {
      status: 200,
      body: JSON.stringify({
        id: `msg_truncated_${requests.length}`,
        type: "message",
        stop_reason: "max_tokens",
        usage: { input_tokens: 10, output_tokens: requests.length * 100, total_tokens: 10 },
        content: [
          {
            type: "tool_use",
            name: "submit_decision",
            input: { decision: "definitely_not_a_real_enum" },
          },
        ],
      }),
    };
  };
  const oldFirstCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  const oldRetryCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  const options = claudeOptionsForTest({ item: { number: 24 } as never, postFn: stubPost });
  try {
    assert.throws(
      () => runClaude(options),
      /Claude review failed for #24: output truncated after max_tokens=32768 \(stop_reason=max_tokens\)/,
    );
  } finally {
    if (oldFirstCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS = oldFirstCap;
    if (oldRetryCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS = oldRetryCap;
  }

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.max_tokens, 16_384);
  assert.equal(requests[1]?.max_tokens, 32_768);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].status, "output_truncated");
  assert.deepEqual(usageEvents[0].tokens, {
    input: 10,
    cache_read: 0,
    cache_creation: 0,
    output: 200,
    reasoning_output: 0,
    total: 10,
  });
});

test("runClaude reports max_tokens retry misses as output truncation", () => {
  const requests: Array<{ max_tokens?: number }> = [];
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    requests.push(body as { max_tokens?: number });
    if (requests.length === 1) {
      return {
        status: 200,
        body: JSON.stringify({
          id: "msg_truncated",
          type: "message",
          stop_reason: "max_tokens",
          usage: { input_tokens: 10, output_tokens: 16_384, total_tokens: 16_394 },
          content: [{ type: "text", text: "partial review" }],
        }),
      };
    }
    return {
      status: 200,
      body: JSON.stringify({
        id: "msg_retry_without_tool",
        type: "message",
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
        content: [{ type: "text", text: "I still cannot fit the decision." }],
      }),
    };
  };
  const oldFirstCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  const oldRetryCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  const options = claudeOptionsForTest({ item: { number: 25 } as never, postFn: stubPost });
  try {
    assert.throws(
      () => runClaude(options),
      /Claude review failed for #25: output truncated after retry max_tokens=32768 .*no submit_decision tool_use/,
    );
  } finally {
    if (oldFirstCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS = oldFirstCap;
    if (oldRetryCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS = oldRetryCap;
  }

  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.max_tokens, 16_384);
  assert.equal(requests[1]?.max_tokens, 32_768);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].status, "output_truncated");
  assert.deepEqual(usageEvents[0].tokens, {
    input: 10,
    cache_read: 0,
    cache_creation: 0,
    output: 20,
    reasoning_output: 0,
    total: 30,
  });
});

test("runClaude throws when the response contains no submit_decision tool_use block", () => {
  const stubPost: ClaudeBridgePostFn = () => ({
    status: 200,
    body: JSON.stringify({
      id: "msg_no_tool",
      type: "message",
      stop_reason: "end_turn",
      content: [{ type: "text", text: "I can't decide." }],
    }),
  });
  assert.throws(
    () => runClaude(claudeOptionsForTest({ item: { number: 8 } as never, postFn: stubPost })),
    /no submit_decision tool_use in response \(stop_reason=end_turn\)/,
  );
});

test("runClaude throws invalid-structured-output when tool_use.input fails parseDecision", () => {
  const stubPost: ClaudeBridgePostFn = () => ({
    status: 200,
    body: JSON.stringify({
      content: [
        {
          type: "tool_use",
          name: "submit_decision",
          input: { decision: "definitely_not_a_real_enum" },
        },
      ],
    }),
  });
  assert.throws(
    () => runClaude(claudeOptionsForTest({ item: { number: 9 } as never, postFn: stubPost })),
    /invalid structured output/,
  );
});

test("runClaude throws on HTTP 5xx from the bridge with the status code in the message", () => {
  const stubPost: ClaudeBridgePostFn = () => ({
    status: 502,
    body: '{"type":"error","error":{"type":"bridge_error","message":"upstream failed"}}',
  });
  assert.throws(
    () => runClaude(claudeOptionsForTest({ item: { number: 10 } as never, postFn: stubPost })),
    /Claude review failed for #10: bridge HTTP 502/,
  );
});

test("runClaude post-fn timeouts surface a 'timed out' marker so slice B's escalator still arms", () => {
  const stubPost: ClaudeBridgePostFn = () => {
    throw new Error("curl timed out after 1000ms");
  };
  let caught: unknown;
  try {
    runClaude(
      claudeOptionsForTest({ item: { number: 11 } as never, postFn: stubPost, timeoutMs: 1000 }),
    );
    assert.fail("expected runClaude to throw");
  } catch (error) {
    caught = error;
  }
  const message = (caught as Error).message;
  assert.match(message, /Claude review failed for #11: timed out after 1000ms/);
  // Critical: failure marker must trip the existing timeout classifier so
  // slice B (per-item escalator) still escalates whichever provider ran.
  assert.equal(isCodexTimeoutError(caught), true);
});

test("runClaude defaults to opus-5-5-200k with adaptive thinking when model is omitted", () => {
  let capturedBody: unknown = null;
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    capturedBody = body;
    return {
      status: 200,
      body: JSON.stringify({
        content: [{ type: "tool_use", name: "submit_decision", input: closeDecision() }],
      }),
    };
  };
  // Force the DEFAULT_CLAUDE_MODEL branch by omitting model in the options.
  const opts = claudeOptionsForTest({ item: { number: 20 } as never, postFn: stubPost });
  // Cast through unknown so we can wipe the model that the test helper sets.
  (opts as unknown as { model: string }).model = "";
  runClaude(opts);
  const sent = capturedBody as { model: string; thinking?: { type: string; display: string } };
  assert.equal(sent.model, "clawrouter/claude-opus-5-5-200k");
  assert.deepEqual(sent.thinking, { type: "adaptive", display: "summarized" });
});

test("runClaude swaps non-Claude model ids for the Claude default before calling the bridge", () => {
  let capturedBody: unknown = null;
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    capturedBody = body;
    return {
      status: 200,
      body: JSON.stringify({
        content: [{ type: "tool_use", name: "submit_decision", input: closeDecision() }],
      }),
    };
  };
  // Workflow currently passes --codex-model gpt-6.2-sol regardless of provider; the
  // bridge must not forward that to Anthropic verbatim.
  runClaude(
    claudeOptionsForTest({ item: { number: 21 } as never, model: "gpt-6.2-sol", postFn: stubPost }),
  );
  const sent = capturedBody as { model: string; thinking?: unknown };
  assert.equal(sent.model, "clawrouter/claude-opus-5-5-200k");
  // Adaptive thinking attaches because the *coerced* model supports it.
  assert.deepEqual(sent.thinking, { type: "adaptive", display: "summarized" });
});

test("runClaude omits the thinking block for models that don't support adaptive thinking", () => {
  let capturedBody: unknown = null;
  const stubPost: ClaudeBridgePostFn = ({ body }) => {
    capturedBody = body;
    return {
      status: 200,
      body: JSON.stringify({
        content: [{ type: "tool_use", name: "submit_decision", input: closeDecision() }],
      }),
    };
  };
  runClaude(
    claudeOptionsForTest({
      item: { number: 22 } as never,
      model: "clawrouter/claude-haiku-4-5",
      postFn: stubPost,
    }),
  );
  const sent = capturedBody as { model: string; thinking?: unknown };
  assert.equal(sent.model, "clawrouter/claude-haiku-4-5");
  assert.equal(sent.thinking, undefined);
});

test("resolveReviewProvider precedence: explicit > env > fallback, with validation", () => {
  // Default fallback when nothing supplied.
  assert.equal(resolveReviewProvider({}), "codex");
  // Caller-supplied fallback wins over the compiled-in 'codex' default.
  assert.equal(resolveReviewProvider({ fallback: "claude-bridge" }), "claude-bridge");
  // Env beats fallback.
  assert.equal(resolveReviewProvider({ env: "claude-bridge", fallback: "codex" }), "claude-bridge");
  // Explicit (profile.reviewProvider) beats env.
  assert.equal(resolveReviewProvider({ explicit: "codex", env: "claude-bridge" }), "codex");
  // Empty / whitespace strings fall through.
  assert.equal(resolveReviewProvider({ explicit: "", env: "  " }), "codex");
  // Unknown provider id from either source throws with a labelled error.
  assert.throws(
    () => resolveReviewProvider({ env: "openai" }),
    /CLAWSWEEPER_REVIEW_PROVIDER has unsupported review provider: openai/,
  );
  assert.throws(
    () => resolveReviewProvider({ explicit: "gpt-5" }),
    /profile\.reviewProvider has unsupported review provider: gpt-5/,
  );
});

test("runReview routes provider 'claude-bridge' through runClaude", () => {
  const expected = closeDecision();
  let routed = false;
  const stubPost: ClaudeBridgePostFn = () => {
    routed = true;
    return {
      status: 200,
      body: JSON.stringify({
        content: [{ type: "tool_use", name: "submit_decision", input: expected }],
      }),
    };
  };
  const decision = runReview({
    provider: "claude-bridge",
    item: { number: 12, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "claude-sonnet-4-5-20250929",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "claude-route-")),
    prompt: "Pretend review prompt body.",
    bridgeUrl: "http://127.0.0.1:9100",
    postFn: stubPost,
  });
  assert.equal(routed, true);
  assert.equal(decision.decision, expected.decision);
});

test("runReview throws a clear error for an unknown provider", () => {
  assert.throws(
    () =>
      runReview({
        // Force an off-type value through to exercise the `default` branch.
        provider: "openai" as never,
        item: { number: 1 } as never,
        context: {} as never,
        git: {} as never,
        model: "x",
        openclawDir: "/tmp/ignored",
        reasoningEffort: "low",
        sandboxMode: "read-only",
        serviceTier: "default",
        timeoutMs: 1000,
        workDir: "/tmp/ignored",
      }),
    /Unknown review provider: openai/,
  );
});

test("isCodexTimeoutError flags spawnSync ETIMEDOUT and 'timed out' messages", () => {
  assert.equal(isCodexTimeoutError("Codex review failed for #4: spawnSync codex ETIMEDOUT"), true);
  assert.equal(isCodexTimeoutError("Codex review failed: timed out after 600000ms"), true);
  assert.equal(isCodexTimeoutError("Codex review failed: process exited with code 1"), false);
  assert.equal(isCodexTimeoutError("Rate limit reached for gpt-6.2-sol on tokens per min"), false);
  assert.equal(isCodexTimeoutError(undefined), false);
  assert.equal(isCodexTimeoutError(null), false);
});

test("codexTimeoutKind sub-classifies watchdog timeout markers", () => {
  assert.equal(
    codexTimeoutKind(
      "[clawsweeper] codex startup timeout after 60000ms with no stdout/stderr output",
    ),
    "startup",
  );
  assert.equal(
    codexTimeoutKind(
      "[clawsweeper] codex inactivity timeout after 120000ms with no stdout/stderr output",
    ),
    "inactivity",
  );
  assert.equal(
    codexTimeoutKind("[clawsweeper] codex backstop timeout after 2700000ms"),
    "backstop",
  );
  assert.equal(codexTimeoutKind("spawnSync codex ETIMEDOUT after 5000ms"), "unknown");
  assert.equal(codexTimeoutKind(""), "unknown");
});

// =====================================================================
// runClaudeCode (direct Claude Code CLI provider)
// =====================================================================

function claudeCodeOptionsForTest(
  overrides: Partial<Parameters<typeof runClaudeCode>[0]> = {},
): Parameters<typeof runClaudeCode>[0] {
  return {
    item: { number: 11, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "clawrouter/claude-sonnet-5-5-200k",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "claude-code-review-")),
    prompt: "Pretend review prompt body for unit tests.",
    ...overrides,
  };
}

test("runClaudeCode spawns claude -p with JSON schema, parses the envelope, and returns a Decision", () => {
  const expected = closeDecision();
  let capturedCmd = "";
  let capturedArgs: readonly string[] = [];
  let capturedInput = "";
  const stubSpawn: SpawnFn = (command, args, opts) => {
    capturedCmd = command;
    capturedArgs = args;
    capturedInput = opts.input ?? "";
    return {
      status: 0,
      stdout: JSON.stringify({
        type: "result",
        is_error: false,
        result: JSON.stringify(expected),
        usage: {
          input_tokens: 11,
          output_tokens: 22,
          cache_read_input_tokens: 3,
          cache_creation_input_tokens: 4,
        },
      }),
      stderr: "",
    };
  };
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn });
  const oldRunId = process.env.GITHUB_RUN_ID;
  const oldRepository = process.env.GITHUB_REPOSITORY;
  delete process.env.GITHUB_RUN_ID;
  delete process.env.GITHUB_REPOSITORY;
  let decision: ReturnType<typeof runClaudeCode> | undefined;
  try {
    decision = runClaudeCode(options);
  } finally {
    if (oldRunId === undefined) delete process.env.GITHUB_RUN_ID;
    else process.env.GITHUB_RUN_ID = oldRunId;
    if (oldRepository === undefined) delete process.env.GITHUB_REPOSITORY;
    else process.env.GITHUB_REPOSITORY = oldRepository;
  }
  assert.ok(decision);
  assert.equal(decision.decision, expected.decision);
  assert.equal(decision.closeReason, expected.closeReason);
  assert.equal(capturedCmd, "claude");
  // CLI flag shape — exact ordering lifted from clawpatch/src/provider.ts.
  assert.ok(capturedArgs.includes("-p"));
  assert.ok(capturedArgs.includes("--output-format"));
  assert.ok(capturedArgs.includes("json"));
  assert.ok(capturedArgs.includes("--json-schema"));
  assert.ok(capturedArgs.includes("--add-dir"));
  assert.ok(capturedArgs.includes("--allowedTools"));
  // Prompt is piped as stdin.
  assert.match(capturedInput, /Pretend review prompt body/);
  // Persisted artifacts.
  assert.equal(existsSync(join(options.workDir, "11.claude-code-prompt.md")), true);
  assert.equal(existsSync(join(options.workDir, "11.claude-code-response.json")), true);
  // Telemetry: provider=anthropic, status=success, session_id from local default.
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].provider, "anthropic");
  assert.equal(usageEvents[0].status, "success");
  assert.equal(usageEvents[0].session_id, "local:clawsweeper-review:valkyriweb/clawsweeper:11");
  // Token usage parsed from the CLI result envelope's top-level `usage`.
  assert.deepEqual(usageEvents[0].tokens, {
    input: 11,
    cache_read: 3,
    cache_creation: 4,
    output: 22,
    reasoning_output: 0,
    total: 40,
  });
});

test("runClaudeCode passes --bare to skip SessionEnd hooks on CI runners (#67)", () => {
  let capturedArgs: readonly string[] = [];
  const stubSpawn: SpawnFn = (_command, args) => {
    capturedArgs = args;
    return {
      status: 0,
      stdout: JSON.stringify({
        type: "result",
        is_error: false,
        result: JSON.stringify(closeDecision()),
      }),
      stderr: "",
    };
  };
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn });
  runClaudeCode(options);
  // `--bare` disables claude's SessionEnd/hooks, LSP, plugin sync, attribution,
  // and auto-memory. Without it, an inherited SessionEnd hook on the self-hosted
  // runner exited nonzero and failed the whole review even when the model
  // returned content.
  assert.ok(
    capturedArgs.includes("--bare"),
    "runClaudeCode must pass --bare so claude skips SessionEnd hooks/LSP/plugin sync on CI runners",
  );
});

test("runClaudeCode maps ETIMEDOUT to the stable 'timed out after Nms' marker", () => {
  const timeoutError = new Error("timed out after 60000ms") as Error & { code: string };
  timeoutError.code = "ETIMEDOUT";
  const stubSpawn: SpawnFn = () => ({
    status: null,
    stdout: "",
    stderr: "",
    error: timeoutError,
  });
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn, timeoutMs: 60_000 });
  assert.throws(
    () => runClaudeCode(options),
    /Claude review failed for #11: timed out after 60000ms/,
  );
  // The thrown error is what isCodexTimeoutError matches against.
  try {
    runClaudeCode(options);
  } catch (error) {
    assert.equal(isCodexTimeoutError(error), true);
  }
  // Telemetry recorded the timeout (two calls = two events).
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 2);
  assert.equal(usageEvents[0].status, "timeout");
});

test("runClaudeCode flags non-JSON envelope output as schema_invalid", () => {
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: "not actually json",
    stderr: "",
  });
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn });
  assert.throws(() => runClaudeCode(options), /non-JSON envelope/);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents[0].status, "schema_invalid");
});

test("runClaudeCode surfaces envelope is_error: true as a provider failure", () => {
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: JSON.stringify({
      type: "result",
      is_error: true,
      error: "rate limit hit",
    }),
    stderr: "",
  });
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn });
  assert.throws(() => runClaudeCode(options), /rate limit hit/);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents[0].status, "failed");
});

test("runClaudeCode reports schema_invalid when the inner result fails Decision parsing", () => {
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: JSON.stringify({
      type: "result",
      is_error: false,
      result: JSON.stringify({ totally: "wrong shape" }),
    }),
    stderr: "",
  });
  const options = claudeCodeOptionsForTest({ spawnFn: stubSpawn });
  assert.throws(() => runClaudeCode(options), /invalid structured output/);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents[0].status, "schema_invalid");
});

test("resolveReviewProvider accepts claude-code", () => {
  assert.equal(resolveReviewProvider({ env: "claude-code" }), "claude-code");
});

// =====================================================================
// runPi (pi-mono-fork CLI)
// =====================================================================

function piOptionsForTest(
  overrides: Partial<Parameters<typeof runPi>[0]> = {},
): Parameters<typeof runPi>[0] {
  return {
    item: { number: 13, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "clawrouter/claude-sonnet-5-5-200k",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "pi-review-")),
    prompt: "Pretend review prompt body for unit tests.",
    ...overrides,
  };
}

test("runPi spawns pi -p with --mode json --no-session and returns a Decision", () => {
  const expected = closeDecision();
  let capturedCmd = "";
  let capturedArgs: readonly string[] = [];
  let capturedInput = "";
  const stubSpawn: SpawnFn = (command, args, opts) => {
    capturedCmd = command;
    capturedArgs = args;
    capturedInput = opts.input ?? "";
    return {
      status: 0,
      stdout: JSON.stringify(expected),
      stderr: "",
    };
  };
  const options = piOptionsForTest({ spawnFn: stubSpawn });
  const decision = runPi(options);
  assert.equal(decision.decision, expected.decision);
  assert.equal(capturedCmd, "pi");
  assert.ok(capturedArgs.includes("-p"));
  assert.ok(capturedArgs.includes("--mode"));
  assert.ok(capturedArgs.includes("json"));
  // --no-session is mandatory to avoid parallel session-DB races.
  assert.ok(capturedArgs.includes("--no-session"));
  // Read-only sandbox keeps inspection tools and Agent for cheap explore subagents.
  assert.ok(capturedArgs.includes("-t"));
  assert.ok(capturedArgs.includes("read,glob,grep,agent,Agent"));
  // Prompt is wrapped with schema instruction.
  assert.match(capturedInput, /Pretend review prompt body/);
  assert.match(capturedInput, /JSON Schema/);
  // Telemetry tagged provider=pi.
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].provider, "pi");
  assert.equal(usageEvents[0].status, "success");
});

test("runPi forwards each configured reasoning effort in Pi argv", () => {
  const expected = closeDecision();
  const cases: ReadonlyArray<{ effort?: string; expectedThinking?: string }> = [
    { effort: "none", expectedThinking: "off" },
    { effort: "low", expectedThinking: "low" },
    { effort: "medium", expectedThinking: "medium" },
    { effort: "high", expectedThinking: "high" },
    { effort: "xhigh", expectedThinking: "xhigh" },
    {},
  ];

  for (const { effort, expectedThinking } of cases) {
    let capturedArgs: readonly string[] = [];
    const stubSpawn: SpawnFn = (_command, args) => {
      capturedArgs = args;
      return { status: 0, stdout: JSON.stringify(expected), stderr: "" };
    };

    runPi(
      piOptionsForTest({
        model: "pi-test",
        reasoningEffort: effort,
        sandboxMode: "",
        spawnFn: stubSpawn,
      }),
    );

    const expectedArgs = ["-p", "--mode", "json", "--no-session", "--model", "pi-test"];
    if (expectedThinking) expectedArgs.push("--thinking", expectedThinking);
    assert.deepEqual(capturedArgs, expectedArgs);
  }
});

test("runPi extracts the last assistant text from a line-stream of JSON events", () => {
  const expected = closeDecision();
  const stream =
    JSON.stringify({ type: "start" }) +
    "\n" +
    JSON.stringify({ type: "tool", name: "read" }) +
    "\n" +
    JSON.stringify({ type: "assistant", text: JSON.stringify(expected) });
  const stubSpawn: SpawnFn = () => ({ status: 0, stdout: stream, stderr: "" });
  const decision = runPi(piOptionsForTest({ spawnFn: stubSpawn }));
  assert.equal(decision.decision, expected.decision);
});

test("runPi tolerates ```json fenced``` payloads in the final assistant text", () => {
  const expected = closeDecision();
  const fenced = "```json\n" + JSON.stringify(expected) + "\n```";
  const stream = JSON.stringify({ type: "assistant", text: fenced });
  const stubSpawn: SpawnFn = () => ({ status: 0, stdout: stream, stderr: "" });
  const decision = runPi(piOptionsForTest({ spawnFn: stubSpawn }));
  assert.equal(decision.decision, expected.decision);
});

function withClaudeMaxTokenEnv<T>(
  caps: { first?: string; retry?: string } | undefined,
  run: () => T,
): T {
  const oldFirstCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  const oldRetryCap = process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  if (caps?.first === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
  else process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS = caps.first;
  if (caps?.retry === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
  else process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS = caps.retry;
  try {
    return run();
  } finally {
    if (oldFirstCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_MAX_TOKENS = oldFirstCap;
    if (oldRetryCap === undefined) delete process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS;
    else process.env.CLAWSWEEPER_CLAUDE_REVIEW_RETRY_MAX_TOKENS = oldRetryCap;
  }
}

// Scar issue-08 replay: the saved truncated payload (stop_reason=max_tokens,
// output_tokens=8191) needs ~9.9K output tokens to finish. The stub bridge
// returns the truncated fixture for any cap below that and the complete retry
// fixture otherwise, so the same fixture pair exercises both the old 8192
// hardcode ("before") and the shipped ladder ("after").
function scarFixturePost(requests: number[], neededOverride?: number): ClaudeBridgePostFn {
  const truncatedBody = readFileSync(
    join("test", "fixtures", "claude-review-truncated-max-tokens.json"),
    "utf8",
  );
  const completeBody = readFileSync(
    join("test", "fixtures", "claude-review-complete-retry.json"),
    "utf8",
  );
  // SAFETY: the fixture is a checked-in Anthropic Messages response with usage.output_tokens.
  const fixture = JSON.parse(completeBody) as { usage: { output_tokens: number } };
  const needed = neededOverride ?? fixture.usage.output_tokens;
  return ({ body }) => {
    // SAFETY: runClaude always sends a Messages request body with numeric max_tokens.
    const request = body as { max_tokens: number };
    const maxTokens = request.max_tokens;
    requests.push(maxTokens);
    return { status: 200, body: maxTokens < needed ? truncatedBody : completeBody };
  };
}

test("scar issue-08 replay: an exhausted cap ladder yields an explicit truncated=true receipt, not a silent low-confidence verdict", () => {
  const requests: number[] = [];
  let receipt: ReviewOutputReceipt | undefined;
  const options = claudeOptionsForTest({
    // SAFETY: runClaude reads only item.number from the item on these paths.
    item: { number: 12 } as never,
    // The model needs more output than any rung of the pinned 8192 ladder
    // (the retry rung is forced above the first, so 8192 -> 16384).
    postFn: scarFixturePost(requests, Number.MAX_SAFE_INTEGER),
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  let failure = "";
  withClaudeMaxTokenEnv({ first: "8192", retry: "8192" }, () => {
    try {
      runClaude(options);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  });
  assert.match(failure, /output truncated after max_tokens=16384 \(stop_reason=max_tokens\)/);
  assert.deepEqual(requests, [8192, 16_384]);
  assert.deepEqual(receipt, {
    truncated: true,
    stopReason: "max_tokens",
    maxTokens: 16_384,
    attempts: 2,
    outputTokens: 8191,
  });
  const decision = codexFailureDecision("claude-bridge", null, failure);
  assert.equal(decision.decision, "keep_open");
  assert.equal(decision.confidence, "low");
  assert.equal(decision.summary, "Claude review failed: output truncation.");
  assert.deepEqual(reviewRuntimeFromOutputReceipt(receipt), {
    outputTruncated: true,
    outputStopReason: "max_tokens",
    outputTokens: 8191,
    outputMaxTokens: 16_384,
    outputAttempts: 2,
  });
});

test("scar issue-08 replay: the default ladder retries past the cap and returns a complete verdict with truncated=false", () => {
  const requests: number[] = [];
  let receipt: ReviewOutputReceipt | undefined;
  const options = claudeOptionsForTest({
    // SAFETY: runClaude reads only item.number from the item on these paths.
    item: { number: 12 } as never,
    postFn: scarFixturePost(requests),
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  // The scar's PR needed ~9.9K output tokens: the shipped 16K first rung
  // already fits, so no retry is spent.
  const decision = withClaudeMaxTokenEnv(undefined, () => runClaude(options));
  assert.deepEqual(requests, [16_384]);
  assert.equal(decision.decision, "keep_open");
  assert.equal(decision.confidence, "high");
  assert.match(decision.summary, /lab release gate/);
  assert.deepEqual(receipt, {
    truncated: false,
    stopReason: "tool_use",
    maxTokens: 16_384,
    attempts: 1,
    outputTokens: 9874,
  });
  assert.equal(
    JSON.parse(readFileSync(join(options.workDir, "12.claude-response.json"), "utf8")).id,
    "msg_01ScarIssue08Retry",
  );
});

test("scar issue-08 replay: a PR needing more than 16K output tokens completes on the 32K retry rung", () => {
  const requests: number[] = [];
  let receipt: ReviewOutputReceipt | undefined;
  const options = claudeOptionsForTest({
    // SAFETY: runClaude reads only item.number from the item on these paths.
    item: { number: 12 } as never,
    postFn: scarFixturePost(requests, 20_000),
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  const decision = withClaudeMaxTokenEnv(undefined, () => runClaude(options));
  assert.deepEqual(requests, [16_384, 32_768]);
  assert.equal(decision.confidence, "high");
  assert.deepEqual(receipt, {
    truncated: false,
    stopReason: "tool_use",
    maxTokens: 32_768,
    attempts: 2,
    outputTokens: 9874,
  });
});

test("runClaude receipt describes the final response, not an earlier capped attempt", () => {
  const cases: Array<{
    name: string;
    second: { status: number; body: string };
    expected: ReviewOutputReceipt;
  }> = [
    {
      name: "retry ends normally without the tool call",
      second: {
        status: 200,
        body: JSON.stringify({
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 700 },
          content: [{ type: "text", text: "no tool" }],
        }),
      },
      expected: {
        truncated: false,
        stopReason: "end_turn",
        maxTokens: 32_768,
        attempts: 2,
        outputTokens: 700,
      },
    },
    {
      name: "retry response has no stop_reason",
      second: {
        status: 200,
        body: JSON.stringify({
          usage: { input_tokens: 1, output_tokens: 50 },
          content: [{ type: "text", text: "no tool" }],
        }),
      },
      expected: { maxTokens: 32_768, attempts: 2, outputTokens: 50 },
    },
    {
      name: "retry fails at the bridge",
      second: { status: 502, body: "bad gateway" },
      expected: { maxTokens: 32_768, attempts: 2 },
    },
    {
      name: "retry returns malformed JSON",
      second: { status: 200, body: "{not json" },
      expected: { maxTokens: 32_768, attempts: 2 },
    },
  ];
  for (const testCase of cases) {
    let calls = 0;
    let receipt: ReviewOutputReceipt | undefined;
    const stubPost: ClaudeBridgePostFn = () => {
      calls += 1;
      if (calls === 1) {
        return {
          status: 200,
          body: JSON.stringify({
            stop_reason: "max_tokens",
            usage: { input_tokens: 1, output_tokens: 16_384 },
            content: [{ type: "text", text: "partial" }],
          }),
        };
      }
      return testCase.second;
    };
    const options = claudeOptionsForTest({
      // SAFETY: runClaude reads only item.number from the item on these paths.
      item: { number: 31 } as never,
      postFn: stubPost,
      onOutputReceipt: (value) => {
        receipt = value;
      },
    });
    withClaudeMaxTokenEnv(undefined, () => {
      assert.throws(() => runClaude(options), /Claude review failed for #31/, testCase.name);
    });
    assert.deepEqual(receipt, testCase.expected, testCase.name);
  }
});

test("runClaude receipt is unknown-truncation when stop_reason is absent on a success", () => {
  let receipt: ReviewOutputReceipt | undefined;
  const stubPost: ClaudeBridgePostFn = () => ({
    status: 200,
    body: JSON.stringify({
      usage: { input_tokens: 1, output_tokens: 10 },
      content: [{ type: "tool_use", name: "submit_decision", input: closeDecision() }],
    }),
  });
  const options = claudeOptionsForTest({
    postFn: stubPost,
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  withClaudeMaxTokenEnv(undefined, () => runClaude(options));
  assert.deepEqual(receipt, { maxTokens: 16_384, attempts: 1, outputTokens: 10 });
});

interface PiAssistantMessageFixture {
  role: "assistant";
  content: never[];
  stopReason?: string;
}

test("parsePiFinalStopReason only trusts the last assistant message", () => {
  const start = JSON.stringify({ type: "message_start", message: { role: "assistant" } });
  const end = (stopReason?: string) => {
    const message: PiAssistantMessageFixture = {
      role: "assistant",
      content: [],
    };
    if (stopReason) message.stopReason = stopReason;
    return JSON.stringify({ type: "message_end", message });
  };
  const toolResult = JSON.stringify({
    type: "message_end",
    message: { role: "toolResult", content: [] },
  });
  // Tool-using session that finished normally.
  assert.equal(
    parsePiFinalStopReason([start, end("toolUse"), toolResult, start, end("stop")].join("\n")),
    "stop",
  );
  // Session cut while the next assistant message was streaming.
  assert.equal(
    parsePiFinalStopReason([start, end("toolUse"), toolResult, start].join("\n")),
    undefined,
  );
  // Later assistant message without a stop reason does not inherit the earlier one.
  assert.equal(parsePiFinalStopReason([end("length"), end()].join("\n")), undefined);
  // Final message capped after earlier tool calls.
  assert.equal(
    parsePiFinalStopReason([start, end("toolUse"), toolResult, start, end("length")].join("\n")),
    "length",
  );
});

test("runClaude reports truncated=false and output_tokens on a first-attempt success", () => {
  let receipt: ReviewOutputReceipt | undefined;
  const stubPost: ClaudeBridgePostFn = () => ({
    status: 200,
    body: JSON.stringify({
      id: "msg_ok",
      type: "message",
      stop_reason: "tool_use",
      usage: { input_tokens: 10, output_tokens: 5405, total_tokens: 5415 },
      content: [{ type: "tool_use", name: "submit_decision", input: closeDecision() }],
    }),
  });
  const options = claudeOptionsForTest({
    // SAFETY: runClaude reads only item.number from the item on these paths.
    item: { number: 3 } as never,
    postFn: stubPost,
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  withClaudeMaxTokenEnv(undefined, () => runClaude(options));
  assert.deepEqual(receipt, {
    truncated: false,
    stopReason: "tool_use",
    maxTokens: 16_384,
    attempts: 1,
    outputTokens: 5405,
  });
});

test("reviewRuntimeFromOutputReceipt leaves fields unknown when the provider gave no receipt", () => {
  assert.deepEqual(reviewRuntimeFromOutputReceipt(undefined), {});
  assert.deepEqual(reviewRuntimeFromOutputReceipt({ outputTokens: 42 }), { outputTokens: 42 });
});

test("runPi surfaces stopReason=length as explicit output truncation", () => {
  const stream =
    JSON.stringify({
      type: "message_end",
      message: {
        role: "assistant",
        stopReason: "length",
        usage: { input: 100, output: 32_000, cacheRead: 0, cacheWrite: 0 },
        content: [{ type: "text", text: '{"decision":"keep_open","closeReason":"none"' }],
      },
    }) + "\n";
  const stubSpawn: SpawnFn = () => ({ status: 0, stdout: stream, stderr: "" });
  let receipt: ReviewOutputReceipt | undefined;
  const options = piOptionsForTest({
    spawnFn: stubSpawn,
    onOutputReceipt: (value) => {
      receipt = value;
    },
  });
  assert.throws(
    () => runPi(options),
    /Pi review failed for #13: output truncated by the model output cap \(stop_reason=length; output_tokens=32000\)/,
  );
  assert.deepEqual(receipt, {
    truncated: true,
    stopReason: "length",
    outputTokens: 32_000,
    attempts: 1,
  });
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents.length, 1);
  assert.equal(usageEvents[0].status, "output_truncated");
});

test("runPi reports truncated=false on a completed message_end", () => {
  const expected = closeDecision();
  const stream = JSON.stringify({
    type: "message_end",
    message: {
      role: "assistant",
      stopReason: "stop",
      usage: { input: 100, output: 4_321, cacheRead: 0, cacheWrite: 0 },
      content: [{ type: "text", text: JSON.stringify(expected) }],
    },
  });
  const stubSpawn: SpawnFn = () => ({ status: 0, stdout: stream, stderr: "" });
  let receipt: ReviewOutputReceipt | undefined;
  const decision = runPi(
    piOptionsForTest({
      spawnFn: stubSpawn,
      onOutputReceipt: (value) => {
        receipt = value;
      },
    }),
  );
  assert.equal(decision.decision, expected.decision);
  assert.deepEqual(receipt, {
    truncated: false,
    stopReason: "stop",
    outputTokens: 4321,
    attempts: 1,
  });
  assert.equal(parsePiFinalStopReason(stream), "stop");
  assert.equal(
    parsePiFinalStopReason(JSON.stringify({ type: "assistant", text: "{}" })),
    undefined,
  );
});

test("runPi maps ETIMEDOUT to the stable 'timed out after Nms' marker", () => {
  const timeoutError = new Error("timed out after 60000ms") as Error & { code: string };
  timeoutError.code = "ETIMEDOUT";
  const stubSpawn: SpawnFn = () => ({
    status: null,
    stdout: "",
    stderr: "",
    error: timeoutError,
  });
  const options = piOptionsForTest({ spawnFn: stubSpawn, timeoutMs: 60_000 });
  assert.throws(() => runPi(options), /Pi review failed for #13: timed out after 60000ms/);
  try {
    runPi(options);
  } catch (error) {
    assert.equal(isCodexTimeoutError(error), true);
  }
});

test("runPi flags malformed (non-JSON) output as schema_invalid", () => {
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: "this is not json at all",
    stderr: "",
  });
  const options = piOptionsForTest({ spawnFn: stubSpawn });
  assert.throws(() => runPi(options), /non-JSON payload/);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents[0].status, "schema_invalid");
});

test("runPi reports schema_invalid when the payload fails Decision parsing", () => {
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: JSON.stringify({ totally: "wrong shape" }),
    stderr: "",
  });
  const options = piOptionsForTest({ spawnFn: stubSpawn });
  assert.throws(() => runPi(options), /invalid structured output/);
  const usageEvents = readFileSync(join(options.workDir, "usage-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(usageEvents[0].status, "schema_invalid");
});

test("resolveReviewProvider accepts pi", () => {
  assert.equal(resolveReviewProvider({ env: "pi" }), "pi");
});

test("runReview dispatches pi to runPi", () => {
  const expected = closeDecision();
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: JSON.stringify(expected),
    stderr: "",
  });
  const decision = runReview({
    provider: "pi",
    item: { number: 88, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "clawrouter/claude-sonnet-5-5-200k",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "pi-dispatch-")),
    prompt: "x",
    spawnFn: stubSpawn,
  });
  assert.equal(decision.decision, expected.decision);
});

test("runReview dispatches claude-code to runClaudeCode", () => {
  const expected = closeDecision();
  const stubSpawn: SpawnFn = () => ({
    status: 0,
    stdout: JSON.stringify({
      type: "result",
      is_error: false,
      result: JSON.stringify(expected),
    }),
    stderr: "",
  });
  const decision = runReview({
    provider: "claude-code",
    item: { number: 99, repo: "valkyriweb/clawsweeper" } as never,
    context: {} as never,
    git: {} as never,
    model: "clawrouter/claude-sonnet-5-5-200k",
    openclawDir: "/tmp/ignored",
    reasoningEffort: "low",
    sandboxMode: "read-only",
    serviceTier: "default",
    timeoutMs: 60_000,
    workDir: mkdtempSync(join(tmpdir(), "claude-code-dispatch-")),
    prompt: "x",
    spawnFn: stubSpawn,
  });
  assert.equal(decision.decision, expected.decision);
});

// ── Next-actions rendering ────────────────────────────────────────────────────

function nextActionsSection(body: string) {
  return `## Next Actions\n\n${body}`;
}

function makeReportWithNextActions(nextActionsBody: string, type = "pull_request") {
  return [
    reportFrontMatter({ type, number: "55001", decision: "keep_open", work_candidate: "none" }),
    "## Summary\n\nThe PR looks good.\n",
    "## What This Changes\n\nAdds narrower validation.\n",
    "## Best Possible Solution\n\nApply the fix.\n",
    "## Reproduction Assessment\n\nNot applicable.\n",
    "## Solution Assessment\n\nNot applicable.\n",
    nextActionsSection(nextActionsBody),
    "## Work Candidate\n\nnone\n",
  ].join("\n");
}

test("next-actions: requiredActions and suggestions parsed by parseDecision", () => {
  const decision = parseDecision(
    closeDecision({
      prRating: {
        proofTier: "C",
        patchTier: "B",
        overallTier: "C",
        summary: "Proof is thin.",
        nextSteps: [],
        requiredActions: ["Add a real terminal screenshot showing the fix in action."],
        suggestions: ["Consider adding a narrow regression test for the changed path."],
      },
    }),
  );
  assert.deepEqual(decision.prRating.requiredActions, [
    "Add a real terminal screenshot showing the fix in action.",
  ]);
  assert.deepEqual(decision.prRating.suggestions, [
    "Consider adding a narrow regression test for the changed path.",
  ]);
});

test("next-actions: report with required+suggestions renders both sections in comment", () => {
  const report = makeReportWithNextActions(
    "⚠️ Action required:\n- Add a real terminal screenshot showing the fix in action.\n\n💡 Suggestions:\n- Consider adding a narrow regression test.",
  );
  const comment = renderReviewCommentFromReport(report, "none");
  assert.match(comment, /⚠️ Action required:/);
  assert.match(comment, /Add a real terminal screenshot/);
  assert.match(comment, /💡 Suggestions:/);
  assert.match(comment, /narrow regression test/);
  assert.doesNotMatch(comment, /✅ No action required/);
});

test("next-actions: empty next-actions section falls back to legacy next-step line in comment", () => {
  const report = makeReportWithNextActions("✅ No action required");
  const comment = renderReviewCommentFromReport(report, "none");
  assert.ok(comment.length > 0);
  assert.doesNotMatch(comment, /⚠️ Action required:/);
});

test("next-actions: suggestions-only renders 💡 Suggestions in comment", () => {
  const report = makeReportWithNextActions(
    "💡 Suggestions:\n- Consider adding a regression test for the edge case.",
  );
  const comment = renderReviewCommentFromReport(report, "none");
  assert.match(comment, /💡 Suggestions:/);
  assert.match(comment, /regression test for the edge case/);
  assert.doesNotMatch(comment, /⚠️ Action required:/);
});

test("next-actions: legacy record with no Next Actions section does not crash", () => {
  const legacyReport = [
    reportFrontMatter({
      type: "pull_request",
      number: "55002",
      decision: "keep_open",
      work_candidate: "none",
    }),
    "## Summary\n\nLegacy record.\n",
    "## What This Changes\n\nMinor fix.\n",
    "## Best Possible Solution\n\nApply the patch.\n",
    "## Reproduction Assessment\n\nNot applicable.\n",
    "## Solution Assessment\n\nNot applicable.\n",
    "## Work Candidate\n\nnone\n",
  ].join("\n");
  const comment = renderReviewCommentFromReport(legacyReport, "none");
  assert.ok(comment.length > 0);
  assert.doesNotMatch(comment, /⚠️ Action required:/);
});

test("next-actions: parsePrRating accepts requiredActions and suggestions as optional", () => {
  const decision = parseDecision(
    closeDecision({
      prRating: {
        proofTier: "B",
        patchTier: "A",
        overallTier: "B",
        summary: "Good patch.",
        nextSteps: [],
        requiredActions: [],
        suggestions: [],
      },
    }),
  );
  assert.deepEqual(decision.prRating.requiredActions, []);
  assert.deepEqual(decision.prRating.suggestions, []);
});

test("next-actions: legacy prRating without requiredActions/suggestions is backward compatible", () => {
  const decision = parseDecision(
    closeDecision({
      prRating: {
        proofTier: "NA",
        patchTier: "NA",
        overallTier: "NA",
        summary: "Not applicable.",
        nextSteps: [],
      },
    }),
  );
  assert.equal(decision.prRating.requiredActions, undefined);
  assert.equal(decision.prRating.suggestions, undefined);
});

test("maintainer low-risk PR with missing proof keeps marker and headline in agreement", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "173",
    decision: "keep_open",
    review_status: "complete",
    author: "valkyriweb",
    author_association: "OWNER",
    pull_head_sha: "4af8c889042d93db870d4885b0a69fecab76b353",
    main_sha: "b862666e21666df4a3fd38f3f07f7456d333bb65",
    low_risk_pass_eligible: "true",
    work_candidate: "none",
  })}

## Summary

Workflow owner rename.

${realBehaviorProofReportSection({
  status: "missing",
  evidenceKind: "none",
  needsContributorAction: false,
  summary: "The PR body has no after-change workflow run.",
})}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  assert.match(comment, /Needs real behavior proof before merge/);
  assert.match(comment, /clawsweeper-verdict:needs-human item=173/);
  assert.doesNotMatch(comment, /clawsweeper-verdict:pass/);
  assert.doesNotMatch(comment, /Codex review: passed\./);
});

test("clean low-risk pass headline agrees with its pass marker", () => {
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "74460",
    decision: "keep_open",
    review_status: "complete",
    pull_head_sha: "abc123def456",
    low_risk_pass_eligible: "true",
    work_candidate: "none",
  })}

## Review Findings

Overall correctness: patch is correct

Overall confidence: 0.9

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  assert.match(comment, /clawsweeper-verdict:pass item=74460 sha=abc123def456/);
  assert.match(comment, /Codex review: passed\./);
  assert.doesNotMatch(comment, /needs maintainer review before merge/);
});

test("pull request review notes name the reviewed PR head, not only the base checkout", () => {
  const head = "4af8c889042d93db870d4885b0a69fecab76b353";
  const base = "b862666e21666df4a3fd38f3f07f7456d333bb65";
  const report = `${reportFrontMatter({
    type: "pull_request",
    number: "173",
    decision: "keep_open",
    review_status: "complete",
    pull_head_sha: head,
    main_sha: base,
    work_candidate: "none",
  })}

## Review Findings

Overall correctness: patch is correct

Full review comments:

- none
`;

  const comment = renderReviewCommentFromReport(report, "none");
  const marker = /clawsweeper-verdict:\S+ item=173 sha=(\w+)/.exec(comment);
  assert.equal(marker?.[1], head);
  assert.match(comment, new RegExp(`reviewed PR head \\[${head.slice(0, 12)}\\]`));
  assert.match(comment, new RegExp(`base checkout \\[${base.slice(0, 12)}\\]`));
  assert.doesNotMatch(comment, new RegExp(`reviewed against \\[${base.slice(0, 12)}`));
});

test("fail-closed PR check conclusion never passes an errored review", () => {
  assert.equal(failClosedConclusion({ result: "nothing_found" }), "success");
  assert.equal(failClosedConclusion({ result: "skipped_non_code" }), "success");
  assert.equal(failClosedConclusion({ result: "findings", highest_severity: "high" }), "failure");
  assert.equal(failClosedConclusion({ result: "findings", highest_severity: "low" }), "neutral");
  assert.equal(failClosedConclusion({ result: "findings", highest_severity: "info" }), "neutral");
  assert.equal(failClosedConclusion({ result: "findings", highest_severity: "medium" }), "failure");
  assert.equal(failClosedConclusion({ result: "findings" }), "failure");
  assert.equal(
    failClosedConclusion({
      result: "findings",
      highest_severity: "high",
      check_conclusion: "success",
    }),
    "failure",
  );
  assert.equal(
    failClosedConclusion({
      result: "findings",
      highest_severity: "low",
      check_conclusion: "success",
    }),
    "neutral",
  );
  assert.equal(failClosedConclusion({ result: "failed", check_conclusion: "neutral" }), "failure");
  assert.equal(failClosedConclusion({ result: "inconclusive" }), "failure");
  assert.equal(failClosedConclusion({}), "failure");
});
