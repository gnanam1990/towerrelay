# Build M01 · Identity

Work only on M01 in branch module/m01-identity. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M01-identity.md. Check the prior merge and current evidence first.

Enforce organization, property, role and unit boundaries. Start with two synthetic buildings with repeated unit codes. Deliver requireMembership(session, incidentId, action) and scoped read projections. Target files include db/migrations/001-identity.sql, src/server/auth.ts, src/server/projection.ts, tests/identity.test.ts.

1. Write and run failing tests. An invite fails on second use. A resident cannot read the same unit code in another building. Revoked SSE access stops.
2. Create membership and session stores. Hash invite tokens. Add policy tests for residents, manager and assigned crew. Bind fixture roles exclusively to demo mode.
3. Check R01, R11. No cross-tenant bytes in snapshots, caches or events. Repeat with a revoked invite.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(identity): enforce organization, property, role and unit boundaries. Return the evidence, PR status and remaining blockers.
