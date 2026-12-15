# Build M04 · Planner

Work only on M04 in branch module/m04-planner. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M04-planner.md. Check the prior merge and current evidence first.

Select the least disruptive feasible authorized plan. Start with scope, windows, verified service gaps, availability, grants and active caps. Deliver evaluate(snapshot) returns ranked choices and rejection categories. Target files include src/domain/intervals.ts, src/domain/rank.ts, tests/planner.test.ts, tests/planner.property.test.ts.

1. Write and run failing tests. Run every cases.json row. Adjacent intervals cannot evade the cap. A missing intermediate restoration cannot be treated as a split.
2. Validate packages first. Merge intervals by unit, evaluate each cap, filter grants and sort lexicographically. Include a blocked state and stable ties.
3. Check R04. All thresholds, shuffled inputs and duplicated intervals pass. Never generate a work option inside the planner.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(planner): select the least disruptive feasible authorized plan. Return the evidence, PR status and remaining blockers.
