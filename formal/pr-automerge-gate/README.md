# PR automerge gate — formal model (Forge pilot cs-sm-pilot-1109)

Agent instructions: [`.agents/skills/verify-pr-automerge-gate/SKILL.md`](../../.agents/skills/verify-pr-automerge-gate/SKILL.md).

## Property

**ClawSweeper merges a PR only when the current ClawSweeper verdict for the exact merged commit is pass.**

- Part 1, `MergedCommitWasReviewed` — holds. `--match-head-commit` in `buildAutomergeMergeArgs` carries it; the router's stale-head checks are a second layer.
- Part 2, `NoMergeOverFailVerdict` — holds since the F1 fix (it broke before: finding F1).

## Finding F1 (fixed)

Before the fix the router could merge a commit after ClawSweeper's review of that same commit changed from pass to needs-changes.

1. Review posts pass for commit H; checks are green.
2. The comment router picks up the pass and holds `expected_head_sha = H`.
3. A re-review (`/clawsweeper re-review` or scheduled) edits the review to needs-changes for H. The review lane runs in a different concurrency group from the router.
4. `executeAutomerge` re-reads the PR view only: head is still H, checks green.
5. `gh pr merge --match-head-commit H` succeeds.

Fix: `automergeCurrentVerdictBlockReason` lists the PR comments fresh as the last step before `gh pr merge` and blocks unless the latest trusted verdict for the merged SHA is a pass. `--match-head-commit` stays. Re-checking inside `validateAutomergeReadiness` alone is not enough (model experiment: `RecheckVerdictBeforeMerge = TRUE` still breaks), so the check sits right at the merge call (`RecheckVerdictAtMerge`).

Evidence:

- TLC: the 6-step path above no longer exists; `check.sh` exits 0 with no violation (66 distinct states). Scratch break (replace the recheck by `null`) gives `NEW VIOLATION: NoMergeOverFailVerdict`.
- Replay: `replay-f1.test.mjs` FLIP now makes no `gh pr merge` call; CONTROL still merges; PRE-FLIPPED still does not.

Residual window, outside the model: the model reads the verdict and merges in one step. In the code that is two `gh` calls (one comments list, then `gh pr merge`), so a flip landing between them still merges (`replay-f1.test.mjs` RESIDUAL WINDOW). It is equivalent to the merge landing just before the review edit. Closing it needs a GitHub-side merge precondition on the comment, or one lock shared by the review lane and the router. After a merge the router reads the verdict once more and logs `late_verdict_flip` when it changed.

## Able to fail

Scratch break in the real code: delete the `--match-head-commit` push in `buildAutomergeMergeArgs` (`src/repair/comment-router-core.ts`). `check.sh` then derives `MatchHeadOnMerge = FALSE` and exits 1 with `NEW VIOLATION: MergedCommitWasReviewed` (path: router clears the merge for H → someone pushes H2 → router merges H2). Break reverted; check back to exit 0. Second scratch break: replace the verdict recheck by `null` → `NEW VIOLATION: NoMergeOverFailVerdict`.

## Chart (sync commit d598b09bba, before the F1 fix)

The chart is the pre-fix model: it still shows the F1 path. After the fix the `router merges` step from "review says fail" no longer exists. States in pink are a merge that breaks the property. Hidden: the `Done` stutter step only.

```mermaid
---
title: "ClawSweeper automerge gate: one PR"
---
stateDiagram-v2
  state "Legend" as legend {
    lg0: open
    lg1: router
    lg2: merged
    lg3: bad
    lg4: Breaks NoMergeOverFailVerdict
    lg5: Path to the NoMergeOverFailVerdict bug
  }
  class lg0 blue
  class lg1 yellow
  class lg2 teal
  class lg3 pink
  class lg4 breaks
  class lg5 bugPath
  s0: Open, no review of this commit
  s1: Open, review says fail
  s2: Open, review says pass
  s3: Router holds a pass, review says pass
  s4: Router holds a pass, review says fail
  s5: Router holds a pass for an old commit
  s6: Router about to merge, review says pass
  s7: Merged after a pass
  s8: Router about to merge, review says fail
  s9: Router about to merge an old commit
  s10: Merged while the review says fail
  [*] --> s0
  s0 --> s0: checks finish green
  s0 --> s1: review posts fail
  s0 --> s2: review posts pass
  s1 --> s2: review posts pass
  s1 --> s0: someone pushes a new commit
  s2 --> s1: review posts fail
  s2 --> s3: router picks up the pass
  s2 --> s0: someone pushes a new commit
  s3 --> s2: router drops this pass (commit moved, checks red, or wait ran out)
  s3 --> s4: review posts fail
  s3 --> s5: someone pushes a new commit
  s3 --> s6: router sees green checks on the reviewed commit
  s4 --> s1: router drops this pass (commit moved, checks red, or wait ran out)
  s4 --> s3: review posts pass
  s4 --> s5: someone pushes a new commit
  s5 --> s0: router drops this pass (commit moved, checks red, or wait ran out)
  s6 --> s7: router merges
  s6 --> s8: review posts fail
  s6 --> s9: someone pushes a new commit
  s4 --> s8: router sees green checks on the reviewed commit
  s5 --> s1: router drops this pass (commit moved, checks red, or wait ran out)
  s5 --> s2: router drops this pass (commit moved, checks red, or wait ran out)
  s8 --> s6: review posts pass
  s8 --> s10: router merges
  s8 --> s9: someone pushes a new commit
  s9 --> s0: GitHub refuses the merge (commit moved)
  s9 --> s1: GitHub refuses the merge (commit moved)
  s9 --> s2: GitHub refuses the merge (commit moved)
  classDef breaks fill:#ffecee,stroke:#e72e3b,stroke-width:2.5px,color:#cd2834
  class s0 blue
  class s0 bugPath
  class s1 blue
  class s2 blue
  class s2 bugPath
  class s3 yellow
  class s3 bugPath
  class s4 yellow
  class s4 bugPath
  class s5 yellow
  class s6 yellow
  class s7 teal
  class s8 yellow
  class s8 bugPath
  class s9 yellow
  class s10 pink
  class s10 breaks
  class s10 bugPath
```

## Files

| File                      | Role                                                                            |
| ------------------------- | ------------------------------------------------------------------------------- |
| `PrAutomergeGate.tla`     | TLA+ model; each action names its code                                          |
| `derive-guards.mjs`       | reads guard constants from the code, prints the TLC config                      |
| `check.sh`                | one-command check (build, derive, TLC, compare with expected)                   |
| `expected-violations.txt` | known findings (none; F1 fixed)                                                 |
| `view.mjs`                | reader's words for `/statechart`                                                |
| `chart.mmd`               | chart at the sync commit                                                        |
| `replay-f1.test.mjs`      | replay of F1 on the real router with a stub `gh` (evidence; not in `pnpm test`) |

Bounds: one PR, 2 head commits, verdicts pass/fail, TLC 1.7.4, 1 worker, ~10 s. See the skill for what the model leaves out.
