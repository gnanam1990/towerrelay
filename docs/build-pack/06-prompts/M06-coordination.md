# Build M06 · Coordination

Work only on M06 in branch module/m06-coordination. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M06-coordination.md. Check the prior merge and current evidence first.

Publish revised plans safely across devices. Start with ranked alternatives, grants, active map and manager revision. Deliver Approve command, outbox, SSE revision channel and reconciliation. Target files include db/migrations/004-events.sql, src/server/commands.ts, src/server/events.ts, tests/approval.integration.test.ts.

1. Write and run failing tests. Race an approval against withdrawal. Replaying an identical request must create one event. A stale approval cannot revive a superseded plan.
2. Lock incident row, check dedupe and revision, recompute inside transaction, append event and notify. Refresh scoped views after reconnect.
3. Check R06, R07, R11. Demonstrate withdrawal, new LATE grant and fresh approval. Preserve the first grant. No duplicate notification after retry.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(coordination): publish revised plans safely across devices. Return the evidence, PR status and remaining blockers.
