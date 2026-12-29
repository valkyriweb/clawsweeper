import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  actionModel,
  actionProvider,
  artifactItemNumbers,
  automationLimit,
  codexReasoningEffortForAction,
  commentSyncBatchOutput,
  commitReviewRefForTarget,
  reviewModelForTarget,
  countActions,
  countCommandActions,
  countRequeueRequired,
  legacyTargetAuthFor,
  mergeApplyReports,
  planOutputFields,
  plannedItemNumberCsv,
  proposedItemNumbers,
  targetAuthFor,
  writeCommentSyncCursor,
} from "../../dist/repair/workflow-utils.js";
import { AUTOMATION_LIMITS, WORKER_CONFIG, workerLimit } from "../../dist/repair/limits.js";

test("commitReviewRefForTarget returns the per-target override or the main default", () => {
  // paperclip ships from its default branch, master, not main.
  assert.equal(commitReviewRefForTarget("leo-labs-ai/paperclip"), "refs/heads/master");
  // A target with no override falls back to the shared main default.
  assert.equal(commitReviewRefForTarget("leo-labs-ai/pi-mono"), "refs/heads/main");
});

test("commit-review-ref CLI resolves the target via --target-repo, as the workflow invokes it", () => {
  // commit-review.yml calls `workflow -- commit-review-ref --target-repo "$TARGET_REPO"`.
  // A positional arg parses to no target and exits non-zero, which is exactly the
  // failure that broke paperclip's commit-review gate after the per-target ref shipped.
  const output = execFileSync(
    process.execPath,
    [
      "dist/repair/workflow-utils.js",
      "commit-review-ref",
      "--target-repo",
      "leo-labs-ai/paperclip",
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  assert.equal(output, "refs/heads/master");

  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ["dist/repair/workflow-utils.js", "commit-review-ref", "leo-labs-ai/paperclip"],
        { cwd: process.cwd(), encoding: "utf8", stdio: "pipe" },
      ),
    /--target-repo is required/,
  );
});

test("target auth resolves explicit routes and denies review-only mutation before minting", () => {
  assert.deepEqual(
    targetAuthFor({ targetRepo: "bermont-digital/sale-sight-plugin", accessMode: "comment" }),
    {
      target_repo: "bermont-digital/sale-sight-plugin",
      target_repo_owner: "bermont-digital",
      target_repo_name: "sale-sight-plugin",
      credential_route: "bermont-digital",
      automation_policy: "review_only",
      access_mode: "comment",
    },
  );
  assert.deepEqual(targetAuthFor({ targetRepo: "CLIP-SA/core-wholesale", accessMode: "mutate" }), {
    target_repo: "clip-sa/core-wholesale",
    target_repo_owner: "clip-sa",
    target_repo_name: "core-wholesale",
    credential_route: "valkyriweb",
    automation_policy: "full",
    access_mode: "mutate",
  });
  assert.deepEqual(targetAuthFor({ targetRepo: "valkyriweb/clawsweeper", accessMode: "read" }), {
    target_repo: "valkyriweb/clawsweeper",
    target_repo_owner: "valkyriweb",
    target_repo_name: "clawsweeper",
    credential_route: "valkyriweb",
    automation_policy: "full",
    access_mode: "read",
  });
  assert.throws(
    () => targetAuthFor({ targetRepo: "bermont-digital/smilerite", accessMode: "mutate" }),
    /review_only.*denies target token access-mode=mutate/,
  );
  assert.throws(
    () => targetAuthFor({ targetRepo: "unknown-org/unknown-repo", accessMode: "read" }),
    /Unsupported target repo/,
  );
});

test("Bermont Kube target tokens use the Bermont route without mutation access", () => {
  for (const accessMode of ["read", "comment"] as const) {
    const auth = targetAuthFor({ targetRepo: "bermont-digital/bermont-kube", accessMode });
    assert.equal(auth.credential_route, "bermont-digital");
    assert.equal(auth.automation_policy, "review_only");
    assert.equal(auth.access_mode, accessMode);
  }
  assert.throws(
    () => targetAuthFor({ targetRepo: "bermont-digital/bermont-kube", accessMode: "mutate" }),
    /review_only.*denies target token access-mode=mutate/,
  );
  assert.throws(
    () => legacyTargetAuthFor("bermont-digital/bermont-kube"),
    /github_app_credential_route=bermont-digital.*legacy Valkyriweb target token/,
  );
});

test("event review token mode is accepted for review_only and full targets", () => {
  const workflow = fs.readFileSync(".github/workflows/sweep.yml", "utf8");
  assert.match(workflow, /automation-policy == 'review_only' && 'comment' \|\| 'mutate'/);
  const expected = { "Detoil/centaur": "comment", "valkyriweb/lue-kube": "mutate" };
  for (const [targetRepo, accessMode] of Object.entries(expected)) {
    const policy = targetAuthFor({ targetRepo, accessMode: "read" }).automation_policy;
    const selected = policy === "review_only" ? "comment" : "mutate";
    assert.equal(selected, accessMode);
    assert.equal(targetAuthFor({ targetRepo, accessMode: selected }).access_mode, accessMode);
  }
  assert.throws(
    () => targetAuthFor({ targetRepo: "Detoil/centaur", accessMode: "mutate" }),
    /review_only.*denies target token access-mode=mutate/,
  );
});

test("lifecycle evidence reads require caller opt-in and the target profile", () => {
  for (const accessMode of ["read", "comment", "mutate"] as const) {
    const base = targetAuthFor({ targetRepo: "valkyriweb/openclaw-claude", accessMode });
    assert.equal(base.lifecycle_evidence_read, undefined);
    assert.deepEqual(
      targetAuthFor({
        targetRepo: "valkyriweb/openclaw-claude",
        accessMode,
        lifecycleEvidenceRead: "false",
      }),
      base,
    );
    assert.deepEqual(
      targetAuthFor({
        targetRepo: "valkyriweb/openclaw-claude",
        accessMode,
        lifecycleEvidenceRead: "true",
      }),
      { ...base, lifecycle_evidence_read: "true" },
    );
  }
  for (const targetRepo of ["valkyriweb/clawsweeper", "bermont-digital/smilerite"]) {
    assert.deepEqual(
      targetAuthFor({ targetRepo, accessMode: "comment", lifecycleEvidenceRead: "true" }),
      targetAuthFor({ targetRepo, accessMode: "comment" }),
    );
  }
  for (const lifecycleEvidenceRead of ["yes", "TRUE", "read"]) {
    assert.throws(
      () =>
        targetAuthFor({
          targetRepo: "valkyriweb/openclaw-claude",
          accessMode: "read",
          lifecycleEvidenceRead,
        }),
      /lifecycle-evidence-read must be true or false/,
    );
  }
  assert.throws(
    () =>
      targetAuthFor({
        targetRepo: "unknown/repo",
        accessMode: "read",
        lifecycleEvidenceRead: "true",
      }),
    /Unsupported target repo/,
  );
  assert.throws(
    () =>
      targetAuthFor({
        targetRepo: "bermont-digital/smilerite",
        accessMode: "mutate",
        lifecycleEvidenceRead: "true",
      }),
    /denies target token/,
  );
});

test("lifecycle opt-in is wired through CLI and all static token branches", () => {
  const output = execFileSync(
    process.execPath,
    [
      "dist/repair/workflow-utils.js",
      "target-auth",
      "--target-repo",
      "valkyriweb/openclaw-claude",
      "--access-mode",
      "comment",
      "--lifecycle-evidence-read",
      "true",
    ],
    { encoding: "utf8" },
  );
  assert.match(output, /^lifecycle_evidence_read=true$/m);
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          "dist/repair/workflow-utils.js",
          "target-auth",
          "--target-repo",
          "valkyriweb/openclaw-claude",
          "--access-mode",
          "comment",
          "--lifecycle-evidence-read",
          "invalid",
        ],
        { encoding: "utf8", stdio: "pipe" },
      ),
    /lifecycle-evidence-read must be true or false/,
  );
  const action = fs.readFileSync(".github/actions/create-target-token/action.yml", "utf8");
  assert.match(action, /lifecycle-evidence-read:[\s\S]*?default: "false"/);
  assert.match(action, /--lifecycle-evidence-read "\$LIFECYCLE_EVIDENCE_READ"/);
  const lifecycleGatedSteps = { checks: 5, actions: 5 };
  for (const [permission, count] of Object.entries(lifecycleGatedSteps)) {
    assert.equal(
      action.split(
        `permission-${permission}: \u0024{{ steps.resolve.outputs.lifecycle_evidence_read == 'true' && 'read' || '' }}`,
      ).length - 1,
      count,
    );
  }
  const tokenStep = (id: string) => {
    const step = action.split(`id: ${id}\n`)[1] ?? "";
    return step.split("\n    - name:")[0];
  };
  assert.match(tokenStep("bermont-digital-comment"), /^\s+permission-contents: read$/m);
  assert.match(tokenStep("valkyriweb-comment"), /^\s+permission-checks: read$/m);
  assert.match(tokenStep("valkyriweb-comment"), /^\s+permission-actions: read$/m);
  assert.doesNotMatch(tokenStep("bermont-digital-comment"), /^\s+permission-checks: read$/m);
  assert.doesNotMatch(tokenStep("bermont-digital-comment"), /^\s+permission-actions: read$/m);
  const router = fs.readFileSync(".github/workflows/repair-comment-router.yml", "utf8");
  assert.match(router, /lifecycle-evidence-read: "true"/);
});

test("legacy target auth permits only configured Valkyriweb routes", () => {
  assert.equal(legacyTargetAuthFor("CLIP-SA/core-wholesale"), "clip-sa/core-wholesale");
  for (const targetRepo of ["bermont-digital/sale-sight-plugin", "bermont-digital/smilerite"]) {
    assert.throws(
      () => legacyTargetAuthFor(targetRepo),
      /github_app_credential_route=bermont-digital.*legacy Valkyriweb target token/,
    );
  }
  assert.throws(() => legacyTargetAuthFor("unknown-org/unknown-repo"), /Unsupported target repo/);
});

test("target-auth CLI emits the route and policy consumed by the facade", () => {
  const output = execFileSync(
    process.execPath,
    [
      "dist/repair/workflow-utils.js",
      "target-auth",
      "--target-repo",
      "bermont-digital/sale-sight-plugin",
      "--access-mode",
      "comment",
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  assert.match(output, /^credential_route=bermont-digital$/m);
  assert.match(output, /^automation_policy=review_only$/m);
  assert.match(output, /^access_mode=comment$/m);
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          "dist/repair/workflow-utils.js",
          "target-auth",
          "--target-repo",
          "bermont-digital/smilerite",
          "--access-mode",
          "mutate",
        ],
        { cwd: process.cwd(), encoding: "utf8", stdio: "pipe" },
      ),
    /review_only.*denies target token access-mode=mutate/,
  );
  assert.equal(
    execFileSync(
      process.execPath,
      [
        "dist/repair/workflow-utils.js",
        "legacy-target-auth",
        "--target-repo",
        "CLIP-SA/core-wholesale",
      ],
      { cwd: process.cwd(), encoding: "utf8" },
    ),
    "clip-sa/core-wholesale",
  );
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        [
          "dist/repair/workflow-utils.js",
          "legacy-target-auth",
          "--target-repo",
          "bermont-digital/sale-sight-plugin",
        ],
        { cwd: process.cwd(), encoding: "utf8", stdio: "pipe" },
      ),
    /github_app_credential_route=bermont-digital/,
  );
});

test("target-token facade contains only static credential branches", () => {
  const action = fs.readFileSync(".github/actions/create-target-token/action.yml", "utf8");
  for (const route of ["valkyriweb", "bermont-digital"]) {
    for (const mode of ["read", "comment", "mutate"]) {
      assert.match(
        action,
        new RegExp(
          `Create ${route === "valkyriweb" ? "Valkyriweb" : "Bermont Digital"} ${mode} token`,
        ),
      );
    }
  }
  assert.match(action, /target-auth/);
  assert.doesNotMatch(action, /secrets\[/);
  assert.doesNotMatch(action, /\$\{\{\s*format\(/);
});

test("manual sweep routes every target token through the facade and keeps control tokens Valkyriweb", () => {
  const workflow = fs.readFileSync(".github/workflows/sweep.yml", "utf8");
  const targetTokenSites =
    workflow.match(/uses: (?:\.\/)?(?:clawsweeper\/)?\.github\/actions\/create-target-token/g) ??
    [];
  assert.equal(targetTokenSites.length, 7);
  assert.match(
    workflow,
    /target_repo:\n\s+description: "Repository to sweep \(explicit configured profile required\)"\n\s+required: true/,
  );
  assert.match(workflow, /^\s+repository_dispatch:\s*\n\s+types: \[clawsweeper_repair_item\]$/m);
  assert.doesNotMatch(workflow, /types: \[clawsweeper_item\]/);
  assert.doesNotMatch(workflow, /^\s+schedule:\s*$/m);
  assert.match(workflow, /repositories: clawsweeper-state/);
  // The Pi package is pulled with a read:packages PAT (secret), not an app token
  // scoped to my-pi, because it is a user-account-scoped GitHub Packages package.
  assert.match(workflow, /token: \$\{\{ secrets\.PI_PACKAGES_TOKEN \}\}/);
  assert.match(workflow, /BERMONT_DIGITAL_CLAWSWEEPER_APP_PRIVATE_KEY/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(
    workflow,
    /CLAWSWEEPER_PROOF_INSPECTION_TOKEN: \$\{\{ steps\.target-read-token\.outputs\.token \}\}/,
  );
});

test("every active legacy target-token mint has a preceding route guard", () => {
  const targetMintSites: Array<{ workflow: string; tokenStep: string }> = [
    { workflow: "commit-review.yml", tokenStep: "Create target read token" },
    { workflow: "commit-review.yml", tokenStep: "Create target checks token" },
    { workflow: "repair-cluster-worker.yml", tokenStep: "Create GitHub App token" },
    { workflow: "repair-commit-finding-intake.yml", tokenStep: "Create GitHub App token" },
    { workflow: "repair-issue-implementation-intake.yml", tokenStep: "Create GitHub App token" },
    { workflow: "verify-reproduction.yml", tokenStep: "Create GitHub App token" },
  ];

  for (const { workflow, tokenStep } of targetMintSites) {
    const source = fs.readFileSync(path.join(".github/workflows", workflow), "utf8");
    const tokenStepIndexes = [...source.matchAll(new RegExp(`- name: ${tokenStep}`, "g"))].map(
      (match) => match.index ?? -1,
    );
    assert.ok(tokenStepIndexes.length > 0, `${workflow} must retain its enumerated target mint`);
    for (const tokenStepIndex of tokenStepIndexes) {
      const precedingSource = source.slice(0, tokenStepIndex);
      const jobStepsIndex = precedingSource.lastIndexOf("\n    steps:");
      const guardIndex = precedingSource.lastIndexOf("- name: Authorize legacy target token");
      assert.ok(
        guardIndex > jobStepsIndex,
        `${workflow} target mint needs a same-job legacy route guard`,
      );
      assert.match(
        precedingSource.slice(guardIndex, tokenStepIndex),
        /legacy-target-auth --target-repo "\$TARGET_REPO"/,
        `${workflow} guard must validate the resolved target repo`,
      );
    }
  }
});

test("comment router mints target tokens through the routed facade", () => {
  const workflow = fs.readFileSync(".github/workflows/repair-comment-router.yml", "utf8");
  assert.match(workflow, /uses: \.\/\.github\/actions\/create-target-token/);
  assert.match(workflow, /BERMONT_DIGITAL_CLAWSWEEPER_APP_PRIVATE_KEY/);
  assert.match(workflow, /automation_policy == 'review_only' && 'comment' \|\| 'mutate'/);
  assert.match(workflow, /CLAWSWEEPER_DISPATCH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(workflow, /legacy-target-auth/);
  assert.doesNotMatch(workflow, /Authorize legacy target token/);
  // Fan-out dispatches configured targets, but interim-skips paperclip until App install
  // (and honors optional skip_comment_router_schedule). Keep paperclip in allowlist.
  assert.match(workflow, /select\(\.target_repo != "leo-labs-ai\/paperclip"\)/);
  assert.match(
    workflow,
    /select\(\.skip_comment_router_schedule != true or \.pi_review_lifecycle == true\)/,
  );
  assert.match(workflow, /config\/target-repositories\.json/);
  assert.doesNotMatch(
    workflow,
    /jq -r '\.repositories\[\]\.target_repo' config\/target-repositories\.json/,
  );
  assert.equal(workflow.match(/gh workflow run/g)?.length, 2);

  const fanout = workflow
    .split("\n  fan-out-scheduled-sweep:\n")[1]
    ?.split("\n  classifier-preflight:\n")[0];
  assert.ok(fanout);
  assert.equal(fanout.match(/uses: actions\/checkout@v5/g)?.length, 1);
  assert.equal(fanout.match(/uses: \.\/\.github\/actions\/setup-pnpm/g)?.length, 1);
  assert.equal(fanout.match(/uses: \.\/\.github\/actions\/setup-state/g)?.length, 1);
  assert.equal(fanout.match(/uses: \.\/\.github\/actions\/route-scheduled-target/g)?.length, 12);
  assert.equal(fanout.match(/gh workflow run/g)?.length, 1);
  assert.match(fanout, /target_repo=valkyriweb\/openclaw-claude/);
  assert.match(fanout, /lifecycle_only=true/);
  assert.match(fanout, /lifecycle_route=mini/);
  assert.match(
    fanout,
    /gh workflow run "repair comment router" --repo "\$GITHUB_REPOSITORY" --ref "\$GITHUB_REF_NAME"/,
  );
  assert.match(fanout, /-f execute=true \\/);
  assert.match(fanout, /CLAWSWEEPER_MODELS: \$\{\{ vars\.CLAWSWEEPER_MODELS \|\| '' \}\}/);
  const scheduled = JSON.parse(
    fs.readFileSync("config/target-repositories.json", "utf8"),
  ).repositories.filter(
    (entry) =>
      entry.target_repo !== "leo-labs-ai/paperclip" &&
      (entry.skip_comment_router_schedule !== true || entry.pi_review_lifecycle === true),
  );
  assert.equal(scheduled.length, 13);
  for (const entry of scheduled) {
    if (entry.pi_review_lifecycle === true) {
      assert.equal(entry.target_repo, "valkyriweb/openclaw-claude");
      assert.equal(fanout.includes(`target-repo: ${entry.target_repo}\n`), false);
      continue;
    }
    const marker = fanout.indexOf(`target-repo: ${entry.target_repo}\n`);
    assert.ok(marker > 0, entry.target_repo);
    const window = fanout.slice(marker, marker + 240);
    assert.match(window, /lifecycle-only: "false"/);
  }
});

test("comment-router schedule skip flag isolates openclaw-claude without dropping it from the allowlist", () => {
  const config = JSON.parse(fs.readFileSync("config/target-repositories.json", "utf8"));
  const repos = config.repositories.map((entry) => entry.target_repo);
  assert.ok(repos.includes("valkyriweb/openclaw-claude"));
  assert.ok(repos.includes("Detoil/centaur"));
  assert.ok(
    !repos.includes("CLIP-SA/core-ai"),
    "core-ai is archived and must stay out of the allowlist",
  );
  assert.ok(repos.includes("RedpointAdvisors/redpoint-operations"));
  assert.ok(repos.includes("RedpointAdvisors/redpoint-kube"));
  assert.ok(repos.includes("RedpointAdvisors/redpoint-data-lake"));
  assert.ok(repos.includes("leo-labs-ai/forge"));
  assert.ok(repos.includes("leo-labs-ai/harbor"));
  assert.ok(repos.includes("valkyriweb/my-pi-roam"));
  assert.equal(repos.length, 23);

  const scheduled = config.repositories
    .filter((entry) => entry.target_repo !== "leo-labs-ai/paperclip")
    .filter((entry) => entry.skip_comment_router_schedule !== true)
    .map((entry) => entry.target_repo);
  assert.equal(scheduled.length, 12);
  assert.ok(!scheduled.includes("valkyriweb/openclaw-claude"));
  assert.ok(!scheduled.includes("leo-labs-ai/paperclip"));
  for (const keep of [
    "bermont-digital/bermont-kube",
    "bermont-digital/sale-sight-plugin",
    "bermont-digital/smilerite",
    "CLIP-SA/core-wholesale",
    "leo-labs-ai/pi-mono",
    "leo-labs-ai/my-pi",
    "valkyriweb/horizon",
    "valkyriweb/clawrouter",
    "valkyriweb/clawsweeper",
    "valkyriweb/openclaw",
    "valkyriweb/lue-kube",
    "Detoil/centaur",
  ]) {
    assert.ok(scheduled.includes(keep), keep);
  }
});

test("native Pi target receives lifecycle-only recovery, not generic schedule scanning", () => {
  const config = JSON.parse(fs.readFileSync("config/target-repositories.json", "utf8"));
  const scheduled = config.repositories.filter(
    (entry) =>
      entry.target_repo !== "leo-labs-ai/paperclip" &&
      (entry.skip_comment_router_schedule !== true || entry.pi_review_lifecycle === true),
  );
  assert.equal(scheduled.length, 13);
  const native = scheduled.filter((entry) => entry.pi_review_lifecycle === true);
  assert.deepEqual(
    native.map((entry) => entry.target_repo),
    ["valkyriweb/openclaw-claude"],
  );
  assert.equal(native[0].skip_comment_router_schedule, true);
});

test("workflow utilities expose automation limits", () => {
  assert.equal(
    automationLimit("review_shards.normal_default"),
    AUTOMATION_LIMITS.review_shards.normal_default,
  );
  assert.equal(
    automationLimit("repair_live_runs.default"),
    AUTOMATION_LIMITS.repair_live_runs.default,
  );
  assert.throws(() => automationLimit("missing.default"), /unknown automation limit/);
});

test("workflow utilities accept positional automation limit CLI paths", () => {
  const output = execFileSync(
    process.execPath,
    ["dist/repair/workflow-utils.js", "limit", "review_shards.normal_default"],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  assert.equal(output, String(AUTOMATION_LIMITS.review_shards.normal_default));
});

test("worker scheduler lets background lanes yield to active work", () => {
  const quietBackgroundCapacity =
    WORKER_CONFIG.workers.max -
    WORKER_CONFIG.workers.reserve_for_interactive -
    WORKER_CONFIG.workers.expansion_reserve;
  assert.equal(
    workerLimit("normal_review"),
    Math.min(AUTOMATION_LIMITS.review_shards.normal_default, quietBackgroundCapacity),
  );
  assert.equal(workerLimit("normal_review", { activeCritical: 21, activeBackground: 13 }), 1);
  assert.equal(workerLimit("commit_review"), AUTOMATION_LIMITS.commit_review.page_size_default);
  assert.equal(workerLimit("commit_review", { activeCritical: 49 }), 1);
  assert.equal(workerLimit("repair"), AUTOMATION_LIMITS.repair_live_runs.default);
  assert.equal(
    workerLimit("docs_maintenance"),
    AUTOMATION_LIMITS.repair_live_runs.docs_maintenance_default,
  );
});

test("workflow utilities derive artifact item numbers and action counts", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  write(path.join(root, "artifacts/shard-a/openclaw-openclaw-42.md"), "report\n");
  write(path.join(root, "artifacts/shard-b/7.md"), "report\n");
  write(
    path.join(root, "apply-report.json"),
    JSON.stringify([{ action: "closed" }, { action: "review_comment_synced" }]),
  );

  assert.deepEqual(artifactItemNumbers(path.join(root, "artifacts")), [7, 42]);
  assert.equal(countActions(path.join(root, "apply-report.json"), ""), 2);
  assert.equal(countActions(path.join(root, "apply-report.json"), "closed"), 1);
});

test("workflow utilities count nested command actions by status", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  const report = path.join(root, "comment-router-latest.json");
  write(
    report,
    JSON.stringify({
      commands: [
        {
          actions: [
            { action: "dispatch_repair", status: "waiting" },
            { action: "dispatch_repair", status: "executed" },
          ],
        },
        {
          actions: [{ action: "dispatch_clawsweeper", status: "waiting" }],
        },
      ],
    }),
  );

  assert.equal(countCommandActions(report, "dispatch_repair"), 2);
  assert.equal(countCommandActions(report, "dispatch_repair", "waiting"), 1);
  assert.equal(countCommandActions(report, "dispatch_clawsweeper", "waiting"), 1);
});

test("workflow utilities count repair results that require requeue", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  write(
    path.join(root, "runs/a/result.json"),
    JSON.stringify({
      actions: [
        { action: "repair_contributor_branch", status: "blocked", requeue_required: true },
        { action: "automerge_repair_outcome_comment", status: "updated" },
      ],
    }),
  );
  write(
    path.join(root, "runs/b/result.json"),
    JSON.stringify({ actions: [{ action: "repair_contributor_branch", status: "pushed" }] }),
  );

  assert.equal(countRequeueRequired(path.join(root, "runs")), 1);
});

test("workflow utilities merge checkpoint reports in numeric order", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  const reports = path.join(root, "reports");
  write(path.join(reports, "apply-report-10.json"), JSON.stringify([{ action: "tenth" }]));
  write(path.join(reports, "apply-report-2.json"), JSON.stringify([{ action: "second" }]));

  const output = path.join(root, "combined.json");
  mergeApplyReports(reports, output);

  assert.deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), [
    { action: "second" },
    { action: "tenth" },
  ]);
});

test("workflow utilities expose planned item numbers for recovery dispatches", () => {
  assert.equal(
    plannedItemNumberCsv({
      candidates: [{ number: 42 }, { number: "7" }, { number: 0 }, { title: "missing" }],
    }),
    "42,7",
  );
});

test("workflow utilities expose review capacity telemetry from plans", () => {
  assert.deepEqual(
    planOutputFields(
      {
        capacity: 300,
        candidates: [{ number: 42 }, { number: 43 }],
        matrix: [{ shard: 0, item_numbers: "42,43" }],
        activeCodexTarget: 1,
        dueBacklog: 17,
        oldestUnreviewedAt: "2026-01-01T00:00:00Z",
        capacityReason: "under capacity: due backlog below planned capacity",
        reviewProvider: "pi",
        reviewPolicy: { model: "clawrouter/claude-opus-5-6-200k" },
      },
      { batchSize: 3, shardCount: 100 },
    ),
    {
      matrix: JSON.stringify([{ shard: 0, item_numbers: "42,43" }]),
      planned_count: "2",
      planned_capacity: "300",
      planned_item_numbers: "42,43",
      planned_shards: "1",
      active_codex_target: "1",
      review_model: "clawrouter/claude-opus-5-6-200k",
      review_provider: "pi",
      due_backlog: "17",
      oldest_unreviewed_at: "2026-01-01T00:00:00Z",
      capacity_reason: "under capacity: due backlog below planned capacity",
    },
  );
});

test("workflow utilities select eligible proposed close records", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  const oldDate = "2024-01-01T00:00:00Z";
  write(
    path.join(root, "records/openclaw-openclaw/items/openclaw-openclaw-5.md"),
    [
      "---",
      "repository: openclaw/openclaw",
      "type: issue",
      "decision: close",
      "confidence: high",
      "action_taken: proposed_close",
      "close_reason: implemented_on_main",
      `item_created_at: ${oldDate}`,
      "---",
      "",
    ].join("\n"),
  );
  write(
    path.join(root, "records/openclaw-openclaw/items/openclaw-openclaw-9.md"),
    [
      "---",
      "repository: openclaw/openclaw",
      "type: pull_request",
      "decision: close",
      "confidence: high",
      "action_taken: proposed_close",
      "close_reason: stale_insufficient_info",
      `item_created_at: ${oldDate}`,
      "---",
      "",
    ].join("\n"),
  );
  write(
    path.join(root, "records/openclaw-openclaw/items/openclaw-openclaw-12.md"),
    [
      "---",
      "repository: openclaw/openclaw",
      "type: pull_request",
      "decision: close",
      "confidence: high",
      "action_taken: proposed_close",
      "close_reason: mostly_implemented_on_main",
      `item_created_at: ${oldDate}`,
      "---",
      "",
    ].join("\n"),
  );
  write(
    path.join(root, "records/openclaw-openclaw/items/openclaw-openclaw-13.md"),
    [
      "---",
      "repository: openclaw/openclaw",
      "type: issue",
      "decision: close",
      "confidence: high",
      "action_taken: proposed_close",
      "close_reason: mostly_implemented_on_main",
      `item_created_at: ${oldDate}`,
      "---",
      "",
    ].join("\n"),
  );
  write(
    path.join(root, "records/openclaw-openclaw/items/openclaw-openclaw-14.md"),
    [
      "---",
      "repository: openclaw/openclaw",
      "type: pull_request",
      "decision: close",
      "confidence: high",
      "action_taken: proposed_close",
      "close_reason: mostly_implemented_on_main",
      `item_created_at: ${new Date().toISOString()}`,
      "---",
      "",
    ].join("\n"),
  );

  const selected = withCwd(root, () =>
    proposedItemNumbers({
      targetRepo: "openclaw/openclaw",
      applyKind: "all",
      applyCloseReasons: "all",
      staleMinAgeDays: 60,
      minAgeDays: 0,
      minAgeMinutes: null,
    }),
  );

  assert.deepEqual(selected, [5, 12]);
});

test("workflow utilities re-elect skipped_changed_since_review records once a fresh review supersedes the skip", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-skip-"));
  const oldDate = "2024-01-01T00:00:00Z";
  const baseFrontMatter = (number, overrides) => {
    const fields = {
      repository: "openclaw/openclaw",
      type: "issue",
      decision: "close",
      confidence: "high",
      action_taken: "skipped_changed_since_review",
      close_reason: "implemented_on_main",
      item_created_at: oldDate,
      ...overrides,
    };
    const lines = ["---"];
    for (const [key, value] of Object.entries(fields)) lines.push(`${key}: ${value}`);
    lines.push("---", "");
    write(
      path.join(root, `records/openclaw-openclaw/items/openclaw-openclaw-${number}.md`),
      lines.join("\n"),
    );
  };

  // #20: fresh review (21:00) AFTER the apply skip (20:00) — should be re-eligible.
  baseFrontMatter(20, {
    reviewed_at: "2026-05-15T21:00:00Z",
    apply_checked_at: "2026-05-15T20:00:00Z",
  });
  // #21: skip is newer than review — stays skipped, stays invisible.
  baseFrontMatter(21, {
    reviewed_at: "2026-05-15T20:00:00Z",
    apply_checked_at: "2026-05-15T21:00:00Z",
  });
  // #22: skip with no apply_checked_at recorded but a review_at present — trust the review.
  baseFrontMatter(22, {
    reviewed_at: "2026-05-15T21:00:00Z",
  });
  // #23: no reviewed_at at all — cannot supersede, stays invisible.
  baseFrontMatter(23, {
    apply_checked_at: "2026-05-15T20:00:00Z",
  });

  const selected = withCwd(root, () =>
    proposedItemNumbers({
      targetRepo: "openclaw/openclaw",
      applyKind: "all",
      applyCloseReasons: "all",
      staleMinAgeDays: 60,
      minAgeDays: 0,
      minAgeMinutes: null,
    }),
  );

  assert.deepEqual(selected, [20, 22]);
});

test("workflow utilities select cursor-based PR comment sync batches", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "clawsweeper-workflow-"));
  const cursorPath = path.join(root, "results/comment-sync-cursors/openclaw-openclaw.json");
  writeCommentSyncRecord(root, 10, "pull_request", "kept_open");
  writeCommentSyncRecord(root, 20, "pull_request", "proposed_close");
  writeCommentSyncRecord(root, 30, "pull_request", "kept_open");
  writeCommentSyncRecord(root, 40, "issue", "kept_open");
  writeCommentSyncRecord(root, 50, "pull_request", "reviewed");

  assert.deepEqual(
    withCwd(root, () =>
      commentSyncBatchOutput({
        targetRepo: "openclaw/openclaw",
        applyKind: "pull_request",
        batchSize: 2,
        cursorPath,
      }),
    ),
    {
      item_numbers: "10,20",
      count: "2",
      cursor: "0",
      next_cursor: "20",
      wrapped: "false",
    },
  );

  writeCommentSyncCursor(cursorPath, 20, "openclaw/openclaw");

  assert.deepEqual(
    withCwd(root, () =>
      commentSyncBatchOutput({
        targetRepo: "openclaw/openclaw",
        applyKind: "pull_request",
        batchSize: 2,
        cursorPath,
      }),
    ),
    {
      item_numbers: "30",
      count: "1",
      cursor: "20",
      next_cursor: "30",
      wrapped: "false",
    },
  );

  writeCommentSyncCursor(cursorPath, 99, "openclaw/openclaw");

  assert.deepEqual(
    withCwd(root, () =>
      commentSyncBatchOutput({
        targetRepo: "openclaw/openclaw",
        applyKind: "pull_request",
        batchSize: 2,
        cursorPath,
      }),
    ),
    {
      item_numbers: "10,20",
      count: "2",
      cursor: "99",
      next_cursor: "20",
      wrapped: "true",
    },
  );
});

function withCwd(cwd, callback) {
  const previous = process.cwd();
  process.chdir(cwd);
  try {
    return callback();
  } finally {
    process.chdir(previous);
  }
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function writeCommentSyncRecord(root, number, type, actionTaken) {
  write(
    path.join(root, `records/openclaw-openclaw/items/openclaw-openclaw-${number}.md`),
    [
      "---",
      "repository: openclaw/openclaw",
      `type: ${type}`,
      "review_status: complete",
      "item_snapshot_hash: abc123",
      `action_taken: ${actionTaken}`,
      "---",
      "",
    ].join("\n"),
  );
}

test("reviewModelForTarget honours a sweep-review registry override", () => {
  const prior = process.env.CLAWSWEEPER_MODELS;
  try {
    process.env.CLAWSWEEPER_MODELS = JSON.stringify({
      "sweep-review": { model: "clawrouter/claude-sonnet-5-6-200k" },
    });
    assert.equal(reviewModelForTarget("leo-labs-ai/pi-mono"), "clawrouter/claude-sonnet-5-6-200k");
    delete process.env.CLAWSWEEPER_MODELS;
    // Unset registry falls back to the provider's default review model.
    assert.equal(typeof reviewModelForTarget("leo-labs-ai/pi-mono"), "string");
    assert.ok(reviewModelForTarget("leo-labs-ai/pi-mono").length > 0);
  } finally {
    if (prior === undefined) delete process.env.CLAWSWEEPER_MODELS;
    else process.env.CLAWSWEEPER_MODELS = prior;
  }
});

test("codexReasoningEffortForAction resolves override, then env, then default", () => {
  const priorModels = process.env.CLAWSWEEPER_MODELS;
  const priorEffort = process.env.CODEX_REASONING_EFFORT;
  try {
    delete process.env.CLAWSWEEPER_MODELS;
    delete process.env.CODEX_REASONING_EFFORT;
    // Default: commit-review is medium, sweep-review is none.
    assert.equal(codexReasoningEffortForAction("commit-review"), "medium");
    assert.equal(codexReasoningEffortForAction("sweep-review"), "none");
    // Env wins over the built-in default.
    process.env.CODEX_REASONING_EFFORT = "medium";
    assert.equal(codexReasoningEffortForAction("sweep-review"), "medium");
    // Registry override wins over env.
    process.env.CLAWSWEEPER_MODELS = JSON.stringify({ "sweep-review": { effort: "low" } });
    assert.equal(codexReasoningEffortForAction("sweep-review"), "low");
  } finally {
    if (priorModels === undefined) delete process.env.CLAWSWEEPER_MODELS;
    else process.env.CLAWSWEEPER_MODELS = priorModels;
    if (priorEffort === undefined) delete process.env.CODEX_REASONING_EFFORT;
    else process.env.CODEX_REASONING_EFFORT = priorEffort;
  }
});

test("actionModel resolves registry override, then fallback, then default", () => {
  const prior = process.env.CLAWSWEEPER_MODELS;
  try {
    delete process.env.CLAWSWEEPER_MODELS;
    // No override, explicit fallback wins.
    assert.equal(actionModel("commit-review", "gpt-6-luna"), "gpt-6-luna");
    // No override, empty fallback -> built-in default.
    assert.equal(actionModel("commit-review", ""), "gpt-6-luna");
    assert.equal(actionModel("sweep-review", ""), "clawrouter/claude-opus-5-6-200k");
    // Registry override wins over the fallback.
    process.env.CLAWSWEEPER_MODELS = JSON.stringify({
      "commit-review": { model: "gpt-6.2-sol" },
    });
    assert.equal(actionModel("commit-review", "gpt-6-luna"), "gpt-6.2-sol");
  } finally {
    if (prior === undefined) delete process.env.CLAWSWEEPER_MODELS;
    else process.env.CLAWSWEEPER_MODELS = prior;
  }
});

test("actionProvider resolves registry override, then validated fallback, then default", () => {
  const prior = process.env.CLAWSWEEPER_MODELS;
  try {
    delete process.env.CLAWSWEEPER_MODELS;
    // Default per action when nothing supplied (prod-inert).
    assert.equal(actionProvider("commit-review", ""), "codex");
    assert.equal(actionProvider("sweep-review", ""), "pi");
    // Valid fallback is honored.
    assert.equal(actionProvider("commit-review", "pi"), "pi");
    // Unknown provider fallback fails closed.
    assert.throws(() => actionProvider("commit-review", "bogus"), /unknown provider fallback/);
    // Provider not allowed for the action fails closed.
    assert.throws(() => actionProvider("repair-worker", "pi"), /does not support provider "pi"/);
    // Registry override wins over the fallback.
    process.env.CLAWSWEEPER_MODELS = JSON.stringify({
      "commit-review": { provider: "pi", model: "clawrouter/claude-opus-5-6-200k" },
    });
    assert.equal(actionProvider("commit-review", "codex"), "pi");
  } finally {
    if (prior === undefined) delete process.env.CLAWSWEEPER_MODELS;
    else process.env.CLAWSWEEPER_MODELS = prior;
  }
});
