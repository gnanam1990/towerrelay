# M04 · Planner

Select the least disruptive feasible authorized plan. Covers R04.

**Prerequisite** — Merged M03.

**Inputs** — Scope, windows, verified service gaps, availability, grants and active caps.

**Outputs and interfaces** — evaluate(snapshot) returns ranked choices and rejection categories.

## Write failing tests first

Run every cases.json row. Adjacent intervals cannot evade the cap. A missing intermediate restoration cannot be treated as a split.

## Implementation

Validate packages first. Merge intervals by unit, evaluate each cap, filter grants and sort lexicographically. Include a blocked state and stable ties.

- `src/domain/intervals.ts`
- `src/domain/rank.ts`
- `tests/planner.test.ts`
- `tests/planner.property.test.ts`

## Definition of done

All thresholds, shuffled inputs and duplicated intervals pass. Never generate a work option inside the planner. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m04-planner`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(planner): select the least disruptive feasible authorized plan
