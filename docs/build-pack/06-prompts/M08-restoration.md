# Build M08 · Restoration

Work only on M08 in branch module/m08-restoration. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M08-restoration.md. Check the prior merge and current evidence first.

Track actual work and verify recovery home by home. Start with approved plan, ordered window logs, affected-unit snapshot. Deliver POST work, PUT recovery, POST close and follow-up queue. Target files include db/migrations/005-recovery.sql, src/domain/recovery.ts, src/ui/FollowUp.tsx, tests/recovery.test.ts.

1. Write and run failing tests. Block early completion, unauthenticated confirmations and closing at 10/12 or 11/12. A corrected still-out response must reopen the case.
2. Require work order and intermediate return. Track unknown separately. Create one follow-up per failed home. Close only on explicit manager action after 12 confirmations.
3. Check R09, R10. 9B and 12B produce distinct actions. A corrected status reopens and retains the prior audit.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(restoration): track actual work and verify recovery home by home. Return the evidence, PR status and remaining blockers.
