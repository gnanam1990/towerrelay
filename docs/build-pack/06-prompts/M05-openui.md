# Build M05 · OpenUI

Work only on M05 in branch module/m05-openui. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M05-openui.md. Check the prior merge and current evidence first.

Generate a contextual decision surface with OpenUI. Start with authorized decision context and registered component library. Deliver POST view, validated Renderer program and allowlisted callback adapter. Target files include src/server/generate.ts, src/ui/library.tsx, src/ui/DecisionPanel.tsx, tests/openui.contract.test.ts.

1. Write and run failing tests. Reject unknown IDs, unsupported components, a forged approval and truncated streams. A valid comparison must support one actual callback.
2. Construct library and prompt. Validate context and output. Bind authoritative values in host components. Gate patches by revision. Add labeled fallback.
3. Check R05. A captured real program changes the decision controls. Invalid output never changes the case. If provider is unavailable log S1 as open.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(openui): generate a contextual decision surface with openui. Return the evidence, PR status and remaining blockers.
