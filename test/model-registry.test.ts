import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_ACTION_CONFIG,
  MODEL_ACTIONS,
  applyRegistrySet,
  isModelAction,
  managedModel,
  modelCatalogRows,
  parseModelRegistry,
  resolveActionConfig,
  resolveAllActions,
  serializeRegistry,
} from "../dist/model-registry.js";

test("unset registry resolves to production defaults", () => {
  const registry = parseModelRegistry(undefined);
  assert.deepEqual(registry, {});
  for (const action of MODEL_ACTIONS) {
    assert.deepEqual(resolveActionConfig(action, registry), DEFAULT_ACTION_CONFIG[action]);
  }
  // Empty string behaves like unset.
  assert.deepEqual(parseModelRegistry(""), {});
  assert.deepEqual(parseModelRegistry("   "), {});
});

test("defaults reflect the intended balance", () => {
  assert.deepEqual(DEFAULT_ACTION_CONFIG["sweep-review"], {
    provider: "pi",
    model: "clawrouter/claude-opus-5-6-200k",
    effort: "none",
  });
  assert.equal(DEFAULT_ACTION_CONFIG["commit-review"].model, "gpt-6-luna");
  assert.equal(DEFAULT_ACTION_CONFIG["commit-review"].effort, "medium");
  assert.equal(DEFAULT_ACTION_CONFIG["repair-worker"].model, "gpt-6-luna");
  assert.equal(DEFAULT_ACTION_CONFIG["issue-implementation"].model, "gpt-6-luna");
});

test("partial overrides merge field-by-field over defaults", () => {
  const registry = parseModelRegistry(JSON.stringify({ "commit-review": { effort: "medium" } }));
  const resolved = resolveActionConfig("commit-review", registry);
  assert.deepEqual(resolved, { provider: "codex", model: "gpt-6-luna", effort: "medium" });
  // Other actions untouched.
  assert.deepEqual(
    resolveActionConfig("sweep-review", registry),
    DEFAULT_ACTION_CONFIG["sweep-review"],
  );
});

test("full override replaces every field", () => {
  const registry = parseModelRegistry(
    JSON.stringify({
      "sweep-review": { provider: "pi", model: "clawrouter/claude-sonnet-5-6-200k", effort: "low" },
    }),
  );
  assert.deepEqual(resolveActionConfig("sweep-review", registry), {
    provider: "pi",
    model: "clawrouter/claude-sonnet-5-6-200k",
    effort: "low",
  });
});

test("current GPT-6.x routes validate for their actual harness", () => {
  for (const model of [
    "gpt-6-luna",
    "gpt-6-luna-200k",
    "gpt-6.1-terra",
    "gpt-6.1-terra-200k",
    "gpt-6.3-astra",
    "gpt-6.3-astra-200k",
    "gpt-6.2-sol",
    "gpt-6.2-sol-200k",
  ]) {
    const registry = parseModelRegistry(
      JSON.stringify({
        "commit-review": { provider: "codex", model, effort: "medium" },
        "repair-worker": { provider: "codex", model, effort: "xhigh" },
        "sweep-review": { provider: "pi", model: `clawrouter/${model}`, effort: "none" },
      }),
    );
    assert.equal(resolveActionConfig("repair-worker", registry).model, model);
    assert.throws(
      () =>
        parseModelRegistry(
          JSON.stringify({
            "repair-worker": { provider: "codex", model: `clawrouter/${model}` },
          }),
        ),
      /not allowed for provider/,
    );
  }
});

test("current Claude and xAI successor routes validate across allowed providers", () => {
  for (const model of [
    "clawrouter/claude-opus-5-6",
    "clawrouter/claude-opus-5-6-200k",
    "clawrouter/claude-sonnet-5-6",
    "clawrouter/claude-sonnet-5-6-200k",
    "clawrouter/claude-fable-5-2-200k",
    "clawrouter/claude-haiku-5-5-100k",
  ]) {
    for (const provider of ["pi", "claude-bridge", "claude-code"] as const) {
      const registry = parseModelRegistry(
        JSON.stringify({
          "sweep-review": { provider, model },
          ...(provider !== "claude-bridge" ? { "commit-review": { provider, model } } : {}),
        }),
      );
      assert.equal(resolveActionConfig("sweep-review", registry).model, model);
      if (provider !== "claude-bridge") {
        assert.equal(resolveActionConfig("commit-review", registry).model, model);
      }
    }
  }
  const grokRegistry = parseModelRegistry(
    JSON.stringify({
      "sweep-review": { provider: "pi", model: "clawrouter/xai/grok-4.7-200k" },
    }),
  );
  assert.equal(
    resolveActionConfig("sweep-review", grokRegistry).model,
    "clawrouter/xai/grok-4.7-200k",
  );
});

test("retired models are rejected from the registry allow-list", () => {
  for (const [provider, model] of [
    ["pi", "clawrouter/claude-haiku-4-5"],
    ["pi", "clawrouter/claude-opus-5-200k"],
    ["pi", "clawrouter/claude-sonnet-5-200k"],
    ["pi", "clawrouter/claude-opus-5-5"],
    ["pi", "clawrouter/claude-opus-5-5-200k"],
    ["pi", "clawrouter/claude-sonnet-5-5"],
    ["pi", "clawrouter/claude-sonnet-5-5-200k"],
    ["claude-bridge", "clawrouter/claude-opus-5-5"],
    ["claude-bridge", "clawrouter/claude-opus-5-5-200k"],
    ["claude-bridge", "clawrouter/claude-sonnet-5-5"],
    ["claude-bridge", "clawrouter/claude-sonnet-5-5-200k"],
    ["claude-code", "clawrouter/claude-opus-5-5"],
    ["claude-code", "clawrouter/claude-opus-5-5-200k"],
    ["claude-code", "clawrouter/claude-sonnet-5-5"],
    ["claude-code", "clawrouter/claude-sonnet-5-5-200k"],
    ["pi", "clawrouter/claude-fable-5-1-200k"],
    ["pi", "clawrouter/xai/grok-4.6"],
    ["pi", "clawrouter/gpt-6-astra-200k"],
    ["pi", "clawrouter/gpt-6-sol-200k"],
    ["pi", "clawrouter/gpt-6.2-astra-200k"],
    ["codex", "gpt-6-astra"],
    ["codex", "gpt-6-sol"],
    ["codex", "gpt-6.2-astra-200k"],
    ["codex", "gpt-5.6-sol"],
    ["codex", "gpt-5.5"],
    ["pi", "claude-opus-4-8"],
  ]) {
    const action = provider === "codex" ? "commit-review" : "sweep-review";
    assert.throws(
      () => parseModelRegistry(JSON.stringify({ [action]: { provider, model } })),
      /not allowed for provider/,
      `${provider}/${model} should be rejected`,
    );
  }
});

test("resolveAllActions covers every action", () => {
  const resolved = resolveAllActions(parseModelRegistry(undefined));
  assert.deepEqual(Object.keys(resolved).sort(), [...MODEL_ACTIONS].sort());
});

test("rejects unknown action, provider, model, and effort", () => {
  assert.throws(() => parseModelRegistry(JSON.stringify({ nope: {} })), /unknown action/);
  assert.throws(
    () => parseModelRegistry(JSON.stringify({ "commit-review": { provider: "bogus" } })),
    /not a known provider/,
  );
  assert.throws(
    () => parseModelRegistry(JSON.stringify({ "commit-review": { model: "gpt-9" } })),
    /not allowed for provider/,
  );
  assert.throws(
    () => parseModelRegistry(JSON.stringify({ "commit-review": { effort: "ludicrous" } })),
    /effort must be one of/,
  );
  assert.deepEqual(parseModelRegistry(JSON.stringify({ "commit-review": { effort: "xhigh" } })), {
    "commit-review": { effort: "xhigh" },
  });
});

test("rejects provider an action does not support", () => {
  assert.throws(
    () => parseModelRegistry(JSON.stringify({ "repair-worker": { provider: "pi" } })),
    /does not support provider/,
  );
});

test("rejects model that does not belong to the chosen provider", () => {
  assert.throws(
    () =>
      parseModelRegistry(
        JSON.stringify({ "sweep-review": { provider: "pi", model: "gpt-6-luna" } }),
      ),
    /not allowed for provider/,
  );
});

test("malformed JSON and non-object roots fail closed", () => {
  assert.throws(() => parseModelRegistry("{not json"), /not valid JSON/);
  assert.throws(() => parseModelRegistry("[]"), /keyed by action/);
  assert.throws(() => parseModelRegistry("42"), /keyed by action/);
});

test("applyRegistrySet merges onto existing config and returns canonical JSON", () => {
  const current = JSON.stringify({
    "commit-review": { provider: "codex", model: "gpt-6-luna" },
  });
  const { json, resolved } = applyRegistrySet(current, "commit-review", { effort: "low" });
  assert.deepEqual(resolved, { provider: "codex", model: "gpt-6-luna", effort: "low" });
  const reparsed = parseModelRegistry(json);
  assert.deepEqual(reparsed["commit-review"], {
    provider: "codex",
    model: "gpt-6-luna",
    effort: "low",
  });
});

test("applyRegistrySet on empty registry seeds one action", () => {
  const { json } = applyRegistrySet(undefined, "issue-implementation", { effort: "medium" });
  assert.deepEqual(JSON.parse(json), { "issue-implementation": { effort: "medium" } });
});

test("applyRegistrySet validates the merged entry as a whole", () => {
  // Existing provider pi + new model gpt-6-luna is invalid together.
  const current = JSON.stringify({ "sweep-review": { provider: "pi" } });
  assert.throws(
    () => applyRegistrySet(current, "sweep-review", { model: "gpt-6-luna" }),
    /not allowed for provider/,
  );
});

test("serializeRegistry emits canonical action order and field order", () => {
  const json = serializeRegistry({
    "issue-implementation": { effort: "high" },
    "sweep-review": { effort: "none", model: "clawrouter/claude-opus-5-6-200k", provider: "pi" },
  });
  const keys = Object.keys(JSON.parse(json));
  assert.deepEqual(keys, ["sweep-review", "issue-implementation"]);
  assert.deepEqual(Object.keys(JSON.parse(json)["sweep-review"]), ["provider", "model", "effort"]);
});

test("catalog lists current codex + anthropic models and flags effort support", () => {
  const rows = modelCatalogRows();
  const luna = rows.find((row) => row.model === "gpt-6-luna");
  const opus = rows.find(
    (row) => row.provider === "pi" && row.model === "clawrouter/claude-opus-5-6-200k",
  );
  const astra63 = rows.find(
    (row) => row.provider === "codex" && row.model === "gpt-6.3-astra-200k",
  );
  assert.ok(luna && luna.provider === "codex" && luna.supportsEffort && !luna.deprecated);
  assert.ok(astra63 && astra63.supportsEffort && !astra63.deprecated);
  assert.ok(opus && !opus.supportsEffort);
});

test("isModelAction guards the action union", () => {
  assert.ok(isModelAction("sweep-review"));
  assert.ok(!isModelAction("sweep"));
  assert.ok(!isModelAction(42));
});

test("managedModel precedence: explicit -> override -> legacyEnv -> default", () => {
  const prior = process.env.CLAWSWEEPER_MODELS;
  try {
    delete process.env.CLAWSWEEPER_MODELS;
    // Default when nothing supplied.
    assert.equal(managedModel("repair-worker", undefined, undefined), "gpt-6-luna");
    // Legacy env used when no explicit/override.
    assert.equal(managedModel("repair-worker", undefined, "gpt-6.2-sol"), "gpt-6.2-sol");
    // Explicit wins over legacy env.
    assert.equal(managedModel("repair-worker", "gpt-6-luna", "gpt-6.2-sol"), "gpt-6-luna");
    // Whitespace-only explicit/env is ignored.
    assert.equal(managedModel("repair-worker", "  ", "  "), "gpt-6-luna");
    // Registry override beats legacy env but loses to explicit.
    process.env.CLAWSWEEPER_MODELS = JSON.stringify({
      "repair-worker": { model: "gpt-6.2-sol" },
    });
    assert.equal(managedModel("repair-worker", undefined, "gpt-6-luna"), "gpt-6.2-sol");
    assert.equal(managedModel("repair-worker", "opus-explicit", "gpt-6-luna"), "opus-explicit");
  } finally {
    if (prior === undefined) delete process.env.CLAWSWEEPER_MODELS;
    else process.env.CLAWSWEEPER_MODELS = prior;
  }
});

test("commit-review rejects claude-bridge (narrowed ACTION_PROVIDERS)", () => {
  assert.throws(
    () =>
      applyRegistrySet(undefined, "commit-review", {
        provider: "claude-bridge",
        model: "clawrouter/claude-opus-5-6-200k",
      }),
    /does not support provider "claude-bridge"/,
  );
});

test("provider-only entry over an empty slot is rejected when the default model is incompatible", () => {
  // {provider:"pi"} with no model would resolve to the codex default model.
  assert.throws(
    () => applyRegistrySet(undefined, "commit-review", { provider: "pi" }),
    /requires an explicit model/,
  );
  // provider + a valid model for that provider is accepted.
  const { resolved } = applyRegistrySet(undefined, "commit-review", {
    provider: "pi",
    model: "clawrouter/claude-opus-5-6-200k",
  });
  assert.equal(resolved.provider, "pi");
  assert.equal(resolved.model, "clawrouter/claude-opus-5-6-200k");
});
