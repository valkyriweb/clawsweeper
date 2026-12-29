import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  REPOSITORY_PROFILES,
  automationPolicyBlockReason,
  issueTriageIntakeBlockReason,
  prReviewCheckBlockReason,
  repositoryProfileFor,
  resolveAutomationCapabilities,
  validateTargetRepositoryConfig,
  requireTargetRepo,
  resolveRepositoryReviewProvider,
  reviewModelForProvider,
} from "../dist/repository-profiles.js";

test("automation policies are explicit and fail closed for protected targets", () => {
  const saleSight = repositoryProfileFor("bermont-digital/sale-sight-plugin");
  const smilerite = repositoryProfileFor("bermont-digital/smilerite");
  assert.equal(saleSight.automationPolicy, "review_only");
  assert.equal(smilerite.automationPolicy, "review_only");
  assert.equal(saleSight.githubAppCredentialRoute, "bermont-digital");
  assert.equal(smilerite.githubAppCredentialRoute, "bermont-digital");
  const centaur = repositoryProfileFor("Detoil/centaur");
  assert.equal(repositoryProfileFor("detoil/centaur").targetRepo, centaur.targetRepo);
  assert.equal(centaur.automationPolicy, "review_only");
  assert.equal(centaur.githubAppCredentialRoute, "valkyriweb");
  for (const capability of [
    "repair",
    "branch_push",
    "pull_request",
    "merge",
    "close",
    "label",
  ] as const) {
    assert.match(automationPolicyBlockReason(centaur.targetRepo, capability) ?? "", /review_only/);
  }
  assert.equal(repositoryProfileFor("valkyriweb/clawsweeper").automationPolicy, "full");
  assert.equal(
    repositoryProfileFor("valkyriweb/clawsweeper").githubAppCredentialRoute,
    "valkyriweb",
  );
  assert.equal(resolveAutomationCapabilities("review_only").repair, false);
  assert.equal(resolveAutomationCapabilities("review_only").labels, false);
  assert.equal(resolveAutomationCapabilities("review_only").review, true);
  assert.equal(resolveAutomationCapabilities("unknown").close, false);
  assert.equal(resolveAutomationCapabilities("unknown").labels, false);
  assert.match(automationPolicyBlockReason(saleSight.targetRepo, "close") ?? "", /review_only/);
  assert.match(automationPolicyBlockReason(saleSight.targetRepo, "label") ?? "", /review_only/);
  assert.equal(automationPolicyBlockReason("valkyriweb/clawsweeper", "label"), null);
  assert.match(
    automationPolicyBlockReason("unknown-org/unknown-repo", "repair") ?? "",
    /unsupported/,
  );
  assert.equal(automationPolicyBlockReason("valkyriweb/clawsweeper", "merge"), null);
});

test("Bermont Kube permits review but blocks every mutation capability", () => {
  const profile = repositoryProfileFor("bermont-digital/bermont-kube");
  assert.equal(profile.automationPolicy, "review_only");
  assert.equal(profile.githubAppCredentialRoute, "bermont-digital");
  assert.equal(profile.checkoutDir, "bermont-kube");
  assert.equal(profile.issueCloseDryRun, true);
  assert.deepEqual(profile.applyCloseRules, { issue: [], pull_request: [] });
  assert.equal(profile.docsMaintainer.enabled, false);
  assert.deepEqual(resolveAutomationCapabilities(profile.automationPolicy), {
    review: true,
    proposals: true,
    repair: false,
    branchPush: false,
    pullRequest: false,
    merge: false,
    close: false,
    labels: false,
  });
  for (const capability of [
    "repair",
    "branch_push",
    "pull_request",
    "merge",
    "close",
    "label",
  ] as const) {
    assert.match(automationPolicyBlockReason(profile.targetRepo, capability) ?? "", /review_only/);
  }
});

test("only the client repositories are held from low-risk auto-pass", () => {
  assert.deepEqual(
    REPOSITORY_PROFILES.filter((profile) => profile.sensitiveRepository === true).map(
      (profile) => profile.targetRepo,
    ),
    ["clip-sa/core-wholesale"],
  );
});

test("target repository schema rejects missing or unknown automation policies", () => {
  const config = JSON.parse(readFileSync("config/target-repositories.json", "utf8"));
  const missingPolicy = structuredClone(config);
  delete missingPolicy.repositories[0].automation_policy;
  assert.throws(() => validateTargetRepositoryConfig(missingPolicy), /automation_policy/);

  const missingRoute = structuredClone(config);
  delete missingRoute.repositories[0].github_app_credential_route;
  assert.throws(() => validateTargetRepositoryConfig(missingRoute), /github_app_credential_route/);

  const unknownRoute = structuredClone(config);
  unknownRoute.repositories[0].github_app_credential_route = "other-app";
  assert.throws(
    () => validateTargetRepositoryConfig(unknownRoute),
    /github_app_credential_route.*valkyriweb.*bermont-digital/,
  );

  const unknownPolicy = structuredClone(config);
  unknownPolicy.repositories[0].automation_policy = "sometimes";
  assert.throws(
    () => validateTargetRepositoryConfig(unknownPolicy),
    /automation_policy.*full.*review_only/,
  );

  const invalidSensitivity = structuredClone(config);
  invalidSensitivity.repositories[0].sensitive_repository = "true";
  assert.throws(
    () => validateTargetRepositoryConfig(invalidSensitivity),
    /sensitive_repository must be a boolean/,
  );

  const invalidReviewLabel = structuredClone(config);
  invalidReviewLabel.repositories[0].post_repair_review_label = "bad\nlabel";
  assert.throws(
    () => validateTargetRepositoryConfig(invalidReviewLabel),
    /post_repair_review_label.*safe GitHub label/,
  );

  const oldSchema = structuredClone(config);
  oldSchema.schema_version = 1;
  assert.throws(
    () => validateTargetRepositoryConfig(oldSchema),
    /Unsupported target repository config schema/,
  );
});

test("native lifecycle opt-in and repair paths are decoded without coercion", () => {
  const config = JSON.parse(readFileSync("config/target-repositories.json", "utf8"));
  const native = repositoryProfileFor("valkyriweb/openclaw-claude");
  assert.equal(native.piReviewLifecycle, true);
  assert.deepEqual(native.repairAllowedPaths, ["docs/**/*.md"]);
  for (const invalid of ["true", 1, null]) {
    const candidate = structuredClone(config);
    candidate.repositories[0].pi_review_lifecycle = invalid;
    assert.throws(
      () => validateTargetRepositoryConfig(candidate),
      /pi_review_lifecycle must be a boolean/,
    );
  }
  for (const invalid of [
    [],
    "docs/**",
    [17],
    [null],
    [""],
    ["/docs/**"],
    ["../docs/**"],
    ["docs\\\\**"],
  ]) {
    const candidate = structuredClone(config);
    candidate.repositories[0].repair_allowed_paths = invalid;
    assert.throws(
      () => validateTargetRepositoryConfig(candidate),
      /repair_allowed_paths must be nonempty repo-relative globs/,
    );
  }
});

test("issue triage intake is an explicit boolean opt-in enabled only for leo-labs-ai/my-pi", () => {
  const config = JSON.parse(readFileSync("config/target-repositories.json", "utf8"));
  const enabledRepos = config.repositories
    .filter((entry: { issue_triage_intake?: unknown }) => entry.issue_triage_intake === true)
    .map((entry: { target_repo: string }) => entry.target_repo);
  assert.deepEqual(enabledRepos, ["leo-labs-ai/my-pi"]);
  const enabled = structuredClone(config);
  enabled.repositories[0].issue_triage_intake = true;
  assert.equal(validateTargetRepositoryConfig(enabled).repositories[0].issueTriageIntake, true);
  for (const invalid of ["true", 1, null]) {
    const candidate = structuredClone(config);
    candidate.repositories[0].issue_triage_intake = invalid;
    assert.throws(
      () => validateTargetRepositoryConfig(candidate),
      /issue_triage_intake must be a boolean/,
    );
  }
  assert.equal(issueTriageIntakeBlockReason("leo-labs-ai/my-pi"), null);
  assert.match(issueTriageIntakeBlockReason("valkyriweb/horizon") ?? "", /not enabled/);
  assert.match(issueTriageIntakeBlockReason("unknown/repo") ?? "", /no configured profile/);
  assert.match(issueTriageIntakeBlockReason("") ?? "", /missing or invalid/);
});

test("pr review check is an explicit boolean opt-in enabled only for opted-in targets", () => {
  const config = JSON.parse(readFileSync("config/target-repositories.json", "utf8"));
  const enabledRepos = config.repositories
    .filter((entry: { pr_review_check?: unknown }) => entry.pr_review_check === true)
    .map((entry: { target_repo: string }) => entry.target_repo);
  assert.deepEqual(enabledRepos, [
    "leo-labs-ai/forge",
    "valkyriweb/my-pi-roam",
    "open-intelligence-south-africa/d90-hive",
    "RedpointAdvisors/redpoint-operations",
    "RedpointAdvisors/redpoint-kube",
    "RedpointAdvisors/redpoint-data-lake",
  ]);
  for (const invalid of ["true", 1, null]) {
    const candidate = structuredClone(config);
    candidate.repositories[0].pr_review_check = invalid;
    assert.throws(
      () => validateTargetRepositoryConfig(candidate),
      /pr_review_check must be a boolean/,
    );
  }
  assert.equal(prReviewCheckBlockReason("open-intelligence-south-africa/d90-hive"), null);
  assert.equal(prReviewCheckBlockReason("Open-Intelligence-South-Africa/D90-Hive"), null);
  assert.equal(prReviewCheckBlockReason("RedpointAdvisors/redpoint-operations"), null);
  assert.equal(prReviewCheckBlockReason("redpointadvisors/redpoint-operations"), null);
  assert.equal(prReviewCheckBlockReason("RedpointAdvisors/redpoint-kube"), null);
  assert.equal(prReviewCheckBlockReason("redpointadvisors/redpoint-kube"), null);
  assert.equal(prReviewCheckBlockReason("RedpointAdvisors/redpoint-data-lake"), null);
  assert.equal(prReviewCheckBlockReason("redpointadvisors/redpoint-data-lake"), null);
  assert.equal(prReviewCheckBlockReason("valkyriweb/my-pi-roam"), null);
  assert.match(prReviewCheckBlockReason("Detoil/centaur") ?? "", /not enabled/);
  assert.match(prReviewCheckBlockReason("unknown/repo") ?? "", /no configured profile/);
  assert.match(prReviewCheckBlockReason("") ?? "", /missing or invalid/);
});

test("Harbor and My Pi Roam are review-only and never close; Harbor has no automatic trigger", () => {
  for (const repo of ["leo-labs-ai/harbor", "valkyriweb/my-pi-roam"]) {
    const profile = repositoryProfileFor(repo);
    assert.equal(profile.automationPolicy, "review_only", repo);
    assert.equal(profile.githubAppCredentialRoute, "valkyriweb", repo);
    assert.deepEqual(profile.applyCloseRules, { issue: [], pull_request: [] }, repo);
    for (const capability of ["repair", "merge", "close", "label"] as const) {
      assert.match(automationPolicyBlockReason(repo, capability) ?? "", /review_only/, repo);
    }
    assert.match(issueTriageIntakeBlockReason(repo) ?? "", /not enabled/, repo);
  }
  assert.match(prReviewCheckBlockReason("leo-labs-ai/harbor") ?? "", /not enabled/);
});

test("webhook dispatch is an explicit boolean opt-in enabled only for Detoil/centaur", () => {
  const config = JSON.parse(readFileSync("config/target-repositories.json", "utf8"));
  const enabledRepos = config.repositories
    .filter((entry: { webhook_dispatch?: unknown }) => entry.webhook_dispatch === true)
    .map((entry: { target_repo: string }) => entry.target_repo);
  assert.deepEqual(enabledRepos, ["Detoil/centaur"]);
  for (const invalid of ["true", 1, null]) {
    const candidate = structuredClone(config);
    candidate.repositories[0].webhook_dispatch = invalid;
    assert.throws(
      () => validateTargetRepositoryConfig(candidate),
      /webhook_dispatch must be a boolean/,
    );
  }
});

test("repositoryProfileFor matches mixed-case input against private target profiles", () => {
  const profile = repositoryProfileFor("CLIP-SA/Core-Wholesale");

  assert.equal(profile.targetRepo, "clip-sa/core-wholesale");
  assert.equal(profile.slug, "clip-sa-core-wholesale");
  assert.equal(profile.checkoutDir, "core-wholesale");
  assert.equal(profile.docsMaintainer.enabled, true);
  assert.deepEqual(profile.docsMaintainer.skipLabels, ["skip-docs-check", "docs-not-needed"]);
  assert.equal(profile.docsMaintainer.mode, "autofix");
  assert.match(profile.docsMaintainer.ownedDocs.join("\n"), /NextJS-Frontend\/AGENTS\.md/);
});

test("repositoryProfileFor carries sale-sight-plugin routing notes", () => {
  const profile = repositoryProfileFor("bermont-digital/sale-sight-plugin");

  assert.equal(profile.targetRepo, "bermont-digital/sale-sight-plugin");
  assert.equal(profile.slug, "bermont-digital-sale-sight-plugin");
  assert.equal(profile.checkoutDir, "sale-sight-plugin");
  assert.equal(profile.automationPolicy, "review_only");
  assert.equal(profile.githubAppCredentialRoute, "bermont-digital");
  assert.match(profile.promptNote, /SaleSight/);
  assert.match(profile.promptNote, /composer run verify/);
  assert.deepEqual(profile.applyCloseRules.issue, []);
  assert.deepEqual(profile.applyCloseRules.pull_request, []);
});

test("leo-labs-ai/paperclip scopes commit-review to its master deploy branch", () => {
  const paperclip = repositoryProfileFor("leo-labs-ai/paperclip");
  assert.equal(paperclip.commitReviewRef, "refs/heads/master");

  // Targets that ship from main leave the field unset; the default applies downstream.
  const piMono = repositoryProfileFor("leo-labs-ai/pi-mono");
  assert.equal(piMono.commitReviewRef, undefined);
});

test("leo-labs-ai/my-pi profile configures the post-repair review handoff", () => {
  const profile = repositoryProfileFor("leo-labs-ai/my-pi");

  assert.equal(profile.postRepairReviewLabel, "agentic-review");
});

test("leo-labs-ai/pi-mono profile carries pi service-area routing notes", () => {
  const profile = repositoryProfileFor("leo-labs-ai/pi-mono");

  assert.equal(profile.targetRepo, "leo-labs-ai/pi-mono");
  assert.equal(profile.slug, "leo-labs-ai-pi-mono");
  assert.equal(profile.checkoutDir, "pi-mono-fork");
  assert.match(profile.promptNote, /area:coding-agent/);
  assert.match(profile.promptNote, /area:extensions/);
  assert.match(profile.promptNote, /area:tui/);
  assert.match(profile.promptNote, /area:sdk/);
  assert.match(profile.promptNote, /area:docs/);
  assert.match(profile.promptNote, /area:tests/);
  assert.deepEqual(profile.applyCloseRules.issue, [
    "implemented_on_main",
    "duplicate_or_superseded",
    "cannot_reproduce",
    "incoherent",
    "not_actionable_in_repo",
    "stale_insufficient_info",
  ]);
  assert.deepEqual(profile.applyCloseRules.pull_request, [
    "implemented_on_main",
    "mostly_implemented_on_main",
    "duplicate_or_superseded",
    "cannot_reproduce",
    "incoherent",
    "not_actionable_in_repo",
  ]);
});

test("valkyriweb/horizon profile carries code-craft and hardening review guidance", () => {
  const profile = repositoryProfileFor("Valkyriweb/Horizon");

  assert.equal(profile.targetRepo, "valkyriweb/horizon");
  assert.equal(profile.slug, "valkyriweb-horizon");
  assert.equal(profile.checkoutDir, "horizon");
  assert.equal(profile.includeMaintainerAuthored, true);
  assert.match(profile.promptNote, /area:billing/);
  assert.match(profile.promptNote, /area:whatsapp/);
  assert.match(profile.promptNote, /code-craft/);
  assert.match(profile.promptNote, /agent-native-hardening/);
  assert.deepEqual(profile.applyCloseRules.issue, []);
  assert.deepEqual(profile.applyCloseRules.pull_request, []);
});

test("openclaw-claude profile uses pi for the narrow review canary", () => {
  const profile = repositoryProfileFor("valkyriweb/openclaw-claude");

  assert.equal(profile.targetRepo, "valkyriweb/openclaw-claude");
  assert.equal(profile.reviewProvider, "pi");
  assert.match(profile.promptNote, /ops\/release triage/);
});

test("review routing matches the live CLAWSWEEPER_MODELS models and current Claude pin", () => {
  assert.equal(reviewModelForProvider("codex"), "gpt-6-luna");
  assert.equal(reviewModelForProvider("pi"), "clawrouter/gpt-6-luna-200k");
  assert.equal(reviewModelForProvider("claude-bridge"), "clawrouter/claude-opus-5-6-200k");
  assert.equal(reviewModelForProvider("claude-code"), "clawrouter/claude-opus-5-6-200k");
});

test("review provider resolution keeps per-target config ahead of env override", () => {
  assert.equal(resolveRepositoryReviewProvider({ explicit: "pi", env: "codex" }), "pi");
  assert.equal(resolveRepositoryReviewProvider({ env: "pi" }), "pi");
  assert.equal(resolveRepositoryReviewProvider({}), "codex");
});

test("private-repo triage disables generic OpenClaw fallback", () => {
  assert.throws(
    () => repositoryProfileFor("OpenClaw/example-tool"),
    /Unsupported target repo: OpenClaw\/example-tool/,
  );
});

test("old Core AI frontend repo is not a target profile", () => {
  assert.throws(
    () => repositoryProfileFor("CLIP-SA/core-ai-frontend"),
    /Unsupported target repo: CLIP-SA\/core-ai-frontend/,
  );
});

test("generic fallback does not support unknown repositories", () => {
  assert.throws(
    () => repositoryProfileFor("other-org/example-tool"),
    /Unsupported target repo: other-org\/example-tool/,
  );
});

test("requireTargetRepo returns explicitly-provided owner/name targets", () => {
  assert.equal(requireTargetRepo("valkyriweb/clawsweeper"), "valkyriweb/clawsweeper");
  assert.equal(requireTargetRepo("openclaw/openclaw"), "openclaw/openclaw");
});

test("requireTargetRepo fails fast when no target is provided", () => {
  for (const value of ["", undefined, "  ", "not-a-repo"]) {
    assert.throws(() => requireTargetRepo(value), /No target repository/);
  }
});

test("profile lookup normalizes candidate target repos as well as input", () => {
  const mixedCaseProfile = {
    ...REPOSITORY_PROFILES[0],
    targetRepo: "Example-Org/Mixed-Case-Repo",
    slug: "example-org-mixed-case-repo",
  };
  REPOSITORY_PROFILES.push(mixedCaseProfile);

  try {
    assert.equal(repositoryProfileFor("example-org/mixed-case-repo"), mixedCaseProfile);
    assert.equal(repositoryProfileFor("EXAMPLE-ORG/MIXED-CASE-REPO"), mixedCaseProfile);
  } finally {
    REPOSITORY_PROFILES.pop();
  }
});
