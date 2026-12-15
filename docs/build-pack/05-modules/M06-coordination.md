# M06 · Coordination

Publish revised plans safely across devices. Covers R06, R07, R11.

**Prerequisite** — Merged M05.

**Inputs** — Ranked alternatives, grants, active map and manager revision.

**Outputs and interfaces** — Approve command, outbox, SSE revision channel and reconciliation.

## Write failing tests first

Race an approval against withdrawal. Replaying an identical request must create one event. A stale approval cannot revive a superseded plan.

## Implementation

Lock incident row, check dedupe and revision, recompute inside transaction, append event and notify. Refresh scoped views after reconnect.

- `db/migrations/004-events.sql`
- `src/server/commands.ts`
- `src/server/events.ts`
- `tests/approval.integration.test.ts`

## Definition of done

Demonstrate withdrawal, new LATE grant and fresh approval. Preserve the first grant. No duplicate notification after retry. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m06-coordination`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(coordination): publish revised plans safely across devices
