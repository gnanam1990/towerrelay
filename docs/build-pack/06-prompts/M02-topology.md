# Build M02 · Topology

Work only on M02 in branch module/m02-topology. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M02-topology.md. Check the prior merge and current evidence first.

Seed Harbor House and attach reports to verified maintenance scope. Start with harbor.json, manager and technician memberships. Deliver resolveScope(mapVersion, group), POST /reports, incident creation, linking and option registration. Target files include db/migrations/002-incidents.sql, src/domain/scope.ts, src/server/incidents.ts, scripts/seed.ts, tests/scope.test.ts.

1. Write and run failing tests. Reject duplicate units, missing edges, unknown groups and cross-property report links. Verify 48 distinct units and 12 on B.
2. Freeze verified service edges. Require assigned technician attribution for options. Suggest related cases by building and service. Preserve reports when detached.
3. Check R01, R02. ALL resolves to 48. Each targeted choice resolves to B only. Stale maps block approval.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(topology): seed harbor house and attach reports to verified maintenance scope. Return the evidence, PR status and remaining blockers.
