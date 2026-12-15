# M08 · Restoration

Track actual work and verify recovery home by home. Covers R09, R10.

**Prerequisite** — Merged M07.

**Inputs** — Approved plan, ordered window logs, affected-unit snapshot.

**Outputs and interfaces** — POST work, PUT recovery, POST close and follow-up queue.

## Write failing tests first

Block early completion, unauthenticated confirmations and closing at 10/12 or 11/12. A corrected still-out response must reopen the case.

## Implementation

Require work order and intermediate return. Track unknown separately. Create one follow-up per failed home. Close only on explicit manager action after 12 confirmations.

- `db/migrations/005-recovery.sql`
- `src/domain/recovery.ts`
- `src/ui/FollowUp.tsx`
- `tests/recovery.test.ts`

## Definition of done

9B and 12B produce distinct actions. A corrected status reopens and retains the prior audit. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m08-restoration`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(restoration): track actual work and verify recovery home by home
