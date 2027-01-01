import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const workflow = readFileSync(
  new URL("../../.github/workflows/repair-comment-router.yml", import.meta.url),
  "utf8",
);
test("classifier preflight is isolated from all router mutations", () => {
  const preflight = workflow
    .split("\n  classifier-preflight:\n")[1]
    ?.split("\n  route-comments:\n")[0];
  const router = workflow.split("\n  route-comments:\n")[1]?.split("\n  alert-on-failure:\n")[0];
  assert.ok(preflight);
  assert.ok(router);
  const condition =
    "github.event_name == 'workflow_dispatch' && inputs.lifecycle_only && !inputs.execute";
  assert.ok(preflight.includes("    if: ${{ " + condition + " && inputs.lifecycle_route == '' }}"));
  assert.ok(
    workflow.includes(
      "  group: ${{ " +
        condition +
        " && format('repair-classifier-preflight-{0}', github.ref) || format('repair-comment-router-{0}',",
    ),
  );
  assert.ok(
    router.includes(
      "    if: ${{ github.event_name != 'schedule' && inputs.lifecycle_route != 'hosted-dispatch' }}",
    ),
  );
  assert.equal(router.includes("!(" + condition + ")"), false);
  assert.match(
    router,
    /Commit comment router ledger\n {8}if: always\(\) && steps\.app_token\.outcome == 'success' && \(github\.event_name != 'workflow_dispatch' \|\| inputs\.execute\)/,
  );
  assert.match(preflight, /    permissions:\n      contents: read\n    steps:/);
  assert.match(
    preflight,
    /uses: actions\/checkout@v5\n        with:\n          persist-credentials: false/,
  );
  assert.match(
    preflight,
    /uses: \.\/\.github\/actions\/setup-pnpm\n        with:\n          build-script: build:repair/,
  );
  assert.match(preflight, /timeout-minutes: 5/);
  assert.match(preflight, /classifyReviewText/);
  assert.ok(
    preflight.includes("result.source !== 'jev' || result.classification !== 'actionable'"),
  );
  assert.ok(
    preflight.includes(
      "fallback.source !== 'fallback' || fallback.classification !== 'actionable'",
    ),
  );
  assert.ok(preflight.includes("probe: 'forced-fallback'"));
  assert.doesNotMatch(
    preflight,
    /create-target-token|create-state-token|setup-state|repair:comment-router|repair:publish-main|GH_TOKEN/,
  );
  assert.doesNotMatch(router, /classifyReviewText|read-only preflight/);
  assert.match(router, /create-target-token/);
  assert.match(router, /repair:publish-main/);
  assert.ok(
    workflow.includes(
      "CLAWSWEEPER_LIFECYCLE_DISPATCH: ${{ github.event.action == 'clawsweeper_review_lifecycle' && 'true' || 'false' }}",
    ),
  );
  assert.doesNotMatch(workflow, /github\.event_path/);
});

test("classifier preflight and route-comments use the mac-mini labels", () => {
  const mini = "\n    runs-on: [self-hosted, macOS, ARM64, mac-mini]\n";
  assert.doesNotMatch(workflow, /lue-clawsweeper-arc/);
  for (const job of ["classifier-preflight", "route-comments"]) {
    const block = workflow.split(`\n  ${job}:\n`)[1]?.split(/\n  [a-z][a-z-]+:\n/)[0];
    assert.ok(block);
    assert.ok(block.includes(mini));
    assert.doesNotMatch(block, /runs-on:.*(?:ubuntu-latest|inputs\.(?:runner|execution_runner))/);
    assert.ok(block.includes("native_gh=/usr/local/bin/gh-native"));
    assert.equal(block.includes("ghx"), false);
  }
  const shared = "\n    runs-on: [self-hosted, lue-clawsweeper]\n";
  const fanOut = workflow
    .split("\n  fan-out-scheduled-sweep:\n")[1]
    ?.split(/\n  [a-z][a-z-]+:\n/)[0];
  assert.ok(fanOut);
  assert.ok(fanOut.includes(mini));
  assert.ok(fanOut.includes('CLAWSWEEPER_LIVE_WORKER_CAPACITY_TIMEOUT_MS: "180000"'));
  assert.equal(fanOut.includes("ghx"), false);
  assert.ok(fanOut.includes("native_gh=/usr/local/bin/gh-native"));
  assert.equal(fanOut.includes("uses: ./.github/actions/route-scheduled-target"), true);
  assert.equal(fanOut.includes("target-repo: valkyriweb/openclaw-claude"), false);
  assert.ok(fanOut.includes("target_repo=valkyriweb/openclaw-claude"));
  assert.ok(fanOut.includes("lifecycle_route=mini"));
  assert.equal(fanOut.includes("CLAWROUTER_API_KEY"), true);
  const handoff = fanOut.split("Dispatch valkyriweb/openclaw-claude")[1] ?? "";
  assert.equal(handoff.includes("CLAWROUTER"), false);
  const proof = workflow.split("\n  dispatch-scheduled-lifecycle:\n")[1] ?? "";
  assert.ok(proof.includes(shared));
  assert.ok(proof.includes("/usr/local/bin/gh-native"));
  assert.equal(proof.includes("CLAWROUTER"), false);
  assert.ok(proof.includes('gh workflow run "repair comment router" --repo "$GITHUB_REPOSITORY"'));
  assert.ok(proof.includes("-f execute=false"));
  assert.ok(proof.includes("lifecycle_route=mini"));
  const alert = workflow.split("\n  alert-on-failure:\n")[1]?.split(/\n  [a-z][a-z-]+:\n/)[0];
  assert.ok(alert);
  assert.ok(alert.includes(shared));
  assert.ok(alert.includes("/usr/local/bin/gh-native"));
  assert.match(
    alert,
    /!\(github\.event_name == 'workflow_dispatch' && inputs\.lifecycle_only && !inputs\.execute\)/,
  );
  assert.equal(alert.includes("CLAWROUTER"), false);
});

test("self-heal limits the primary App token to the engine and any same-owner target", () => {
  for (const name of ["repair-self-heal", "repair-conflict-self-heal"]) {
    const source = readFileSync(
      new URL(`../../.github/workflows/${name}.yml`, import.meta.url),
      "utf8",
    );
    const token = source.split("        id: app_token\n")[1]?.split("\n      - ")[0];
    assert.ok(token);
    assert.ok(token.includes("repositories: ${{ github.event.repository.name }}"));
    assert.ok(token.includes("permission-contents: read"));
    assert.ok(
      token.includes(
        "permission-actions: ${{ env.SELF_HEAL_EXECUTE == 'true' && 'write' || 'read' }}",
      ),
    );
    if (name === "repair-self-heal") continue;
    assert.ok(token.includes("${{ steps.scope.outputs.extra }}"));
    const scope = source.split("        id: scope\n        run: |\n")[1]?.split("\n      - ")[0];
    assert.ok(scope);
    for (const [target, expected] of [
      ["example/engine", ""],
      ["Example/other", "extra=,other"],
      ["elsewhere/other", ""],
      ["example/other,third", null],
      ["example/other\nextra=,third", null],
    ] as const) {
      const dir = mkdtempSync(join(tmpdir(), "self-heal-scope-"));
      try {
        const output = join(dir, "outputs");
        const result = spawnSync("bash", ["-c", scope], {
          encoding: "utf8",
          env: {
            PATH: process.env.PATH,
            GITHUB_REPOSITORY: "example/engine",
            GITHUB_REPOSITORY_OWNER: "example",
            GITHUB_OUTPUT: output,
            INPUTS_TARGET_REPO_RESOLVED: target,
          },
        });
        assert.equal(result.status, expected === null ? 1 : 0, target);
        const actual = existsSync(output) ? readFileSync(output, "utf8").trim() : "";
        assert.equal(actual, expected ?? "");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
});

test("mac-mini router jobs and self-hosted repair jobs select native gh and fail closed if absent", () => {
  const worker = readFileSync(
    new URL("../../.github/workflows/repair-cluster-worker.yml", import.meta.url),
    "utf8",
  );
  for (const [job, source] of [
    ["fan-out-scheduled-sweep", workflow],
    ["classifier-preflight", workflow],
    ["route-comments", workflow],
    ["cluster", worker],
    ["execute", worker],
  ]) {
    const block = source.split(`\n  ${job}:\n`)[1]?.split(/\n  [a-z][a-z-]+:\n/)[0];
    const step = block
      ?.split("      - name: Select native GitHub CLI\n")[1]
      ?.split("\n      - ")[0];
    assert.ok(step);
    if (source === worker)
      assert.ok(step.includes("if: ${{ runner.environment == 'self-hosted' }}"));
    const script = step.split("        run: |\n")[1].replace(/^          /gm, "");
    assert.ok(script.includes("native_gh=/usr/local/bin/gh-native"));
    assert.ok(script.includes('echo "GH_BIN=$native_gh" >> "$GITHUB_ENV"'));
    const dir = mkdtempSync(join(tmpdir(), "router-native-cli-"));
    try {
      const native = join(dir, "native gh");
      writeFileSync(
        native,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo native-version; else test "$GH_TOKEN" = synthetic-fixture && echo scoped-auth-preserved; fi\n',
        { mode: 0o700 },
      );
      const env = {
        ...process.env,
        TEST_NATIVE_GH: native,
        RUNNER_TEMP: dir,
        GITHUB_PATH: join(dir, "path"),
        GITHUB_ENV: join(dir, "env"),
        GH_TOKEN: "synthetic-fixture",
      };
      const rendered = script.replace(
        "native_gh=/usr/local/bin/gh-native",
        'native_gh="$TEST_NATIVE_GH"',
      );
      const result = spawnSync(
        "bash",
        [
          "-c",
          `${rendered}\nIFS= read -r selected_dir < "$GITHUB_PATH"\nexport PATH="$selected_dir:$PATH"\nunset GH_BIN\ngh api metadata`,
        ],
        { env, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /scoped-auth-preserved/);
      const missingPath = join(dir, "missing-path-output");
      const missing = spawnSync("bash", ["-c", rendered], {
        env: { ...env, TEST_NATIVE_GH: join(dir, "absent"), GITHUB_PATH: missingPath },
        encoding: "utf8",
      });
      assert.notEqual(missing.status, 0);
      assert.equal(existsSync(missingPath), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const bindings = {
  DISPATCH_TARGET_REPO: ["target_repo", "--repo"],
  DISPATCH_LOOKBACK_MINUTES: ["lookback_minutes", "--lookback-minutes"],
  DISPATCH_MAX_COMMENTS: ["max_comments", "--max-comments"],
  DISPATCH_ITEM_NUMBER: ["item_number", "--item-numbers"],
  DISPATCH_COMMENT_ID: ["comment_id", "--comment-ids"],
  DISPATCH_STATUS_COMMENT_ID: ["status_comment_id", "--status-comment-id"],
  DISPATCH_FORCE_REPROCESS: ["force_reprocess", "--force-reprocess"],
};

for (const name of ["Route ClawSweeper comments", "Retry waiting repair dispatches"]) {
  test(`${name} treats dispatch payload as data and preserves manual inputs`, () => {
    const step = workflow.split(`      - name: ${name}\n`)[1]?.split("\n      - ")[0];
    assert.ok(step);
    const script = step.split("        run: |\n")[1].replace(/^          /gm, "");
    assert.doesNotMatch(script, /\$\{\{[^}]*github\.event\.client_payload/);
    for (const [variable, [field]] of Object.entries(bindings)) {
      assert.match(
        workflow,
        new RegExp(
          `  ${variable}: \\$\\{\\{ github\\.event\\.client_payload\\.${field}(?: | \\|\\|)`,
        ),
      );
    }
    const dir = mkdtempSync(join(tmpdir(), "router-shell-"));
    try {
      const marker = join(dir, "injected");
      const payload = `"; touch '${marker}'; # $(touch '${marker}') \`touch '${marker}'\` 'quoted'\nnext line`;
      const env = {
        ...process.env,
        ROUTER_TARGET_REPO: "owner/manual",
        ROUTER_LOOKBACK_MINUTES: "180",
        ROUTER_SINCE: "2026-01-01T00:00:00Z",
        ROUTER_MAX_COMMENTS: "100",
        ROUTER_ITEM_NUMBERS: "42",
        ROUTER_COMMENT_IDS: "123",
        ROUTER_RUNNER: '["self-hosted","macOS"]',
        ROUTER_EXECUTION_RUNNER: '["self-hosted","macOS"]',
        ROUTER_FORCE_REPROCESS: "true",
        INPUTS_EXECUTE: "true",
        STEPS_WAITING_REPAIR_DISPATCHES_COUNT: "1",
        ...Object.fromEntries(Object.keys(bindings).map((key) => [key, payload])),
      };
      for (const event of ["repository_dispatch", "workflow_dispatch"]) {
        const rendered = script.replace(/\$\{\{\s*(.*?)\s*\}\}/g, (_, expression: string) => {
          if (expression === "github.event_name") return event;
          if (expression === "vars.CLAWSWEEPER_COMMENT_ROUTER_EXECUTE || '0'") return "0";
          throw new Error(`Unexpected shell interpolation: ${expression}`);
        });
        const result = spawnSync("bash", ["-c", `pnpm() { printf '%s\\0' "$@"; }\n${rendered}`], {
          env,
          encoding: "utf8",
        });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(existsSync(marker), false, "payload executed a command");
        // The retry step prints a progress line before invoking pnpm.
        const args = result.stdout
          .slice(result.stdout.indexOf("run\0repair:comment-router\0"))
          .split("\0");
        assert.ok(args.includes("--execute"));
        if (event === "repository_dispatch") {
          for (const [, flag] of Object.values(bindings).slice(0, -1)) {
            assert.equal(args[args.indexOf(flag) + 1], payload);
          }
          assert.ok(!args.includes("--force-reprocess"));
          assert.ok(!args.includes("--since"));
        } else {
          for (const [flag, value] of [
            ["--repo", env.ROUTER_TARGET_REPO],
            ["--since", env.ROUTER_SINCE],
            ["--item-numbers", "42"],
            ["--comment-ids", "123"],
            ["--runner", env.ROUTER_RUNNER],
          ]) {
            assert.equal(args[args.indexOf(flag) + 1], value);
          }
          assert.ok(args.includes("--force-reprocess"));
          assert.ok(!args.includes("--status-comment-id"));
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("scheduled target summary names a waiting-detection failure", () => {
  const action = readFileSync(
    new URL("../../.github/actions/route-scheduled-target/action.yml", import.meta.url),
    "utf8",
  );
  const step = action.split("- name: Record scheduled target result\n")[1];
  assert.ok(step);
  assert.match(step, /WAITING_OUTCOME: \$\{\{ steps\.waiting\.outcome \}\}/);
  const body = step.split("run: |\n")[1];
  assert.ok(body);
  const indent = body.match(/^ +/m)?.[0].length ?? 0;
  const script = body
    .split("\n")
    .map((line) => line.slice(indent))
    .join("\n");
  const dir = mkdtempSync(join(tmpdir(), "scheduled-target-summary-"));
  const summary = join(dir, "summary.md");
  const record = (outcomes: Record<string, string>) => {
    writeFileSync(summary, "");
    return spawnSync("bash", ["-c", script], {
      encoding: "utf8",
      env: {
        ...process.env,
        TARGET_REPO: "valkyriweb/clawsweeper",
        GITHUB_STEP_SUMMARY: summary,
        RUNNER_TEMP: dir,
        AUTH_OUTCOME: "success",
        TOKEN_OUTCOME: "success",
        ROUTE_OUTCOME: "success",
        PUBLISH_OUTCOME: "success",
        WAITING_OUTCOME: "success",
        RETRY_OUTCOME: "skipped",
        RETRY_PUBLISH_OUTCOME: "skipped",
        ...outcomes,
      },
    });
  };
  try {
    const waitingFailed = record({ WAITING_OUTCOME: "failure", RETRY_OUTCOME: "skipped" });
    assert.notEqual(waitingFailed.status, 0, waitingFailed.stdout);
    assert.match(
      readFileSync(summary, "utf8"),
      /\| valkyriweb\/clawsweeper \| failure \(waiting\) \|/,
    );
    const routeFailed = record({
      ROUTE_OUTCOME: "failure",
      WAITING_OUTCOME: "skipped",
      PUBLISH_OUTCOME: "success",
    });
    assert.notEqual(routeFailed.status, 0);
    assert.match(
      readFileSync(summary, "utf8"),
      /\| valkyriweb\/clawsweeper \| failure \(route\) \|/,
    );
    const countedZero = record({});
    assert.equal(countedZero.status, 0, countedZero.stderr);
    assert.match(readFileSync(summary, "utf8"), /\| valkyriweb\/clawsweeper \| success \|/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
