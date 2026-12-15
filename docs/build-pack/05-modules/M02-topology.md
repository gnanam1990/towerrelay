# M02 · Topology

Seed Harbor House and attach reports to verified maintenance scope. Covers R01, R02.

**Prerequisite** — Merged M01.

**Inputs** — harbor.json, manager and technician memberships.

**Outputs and interfaces** — resolveScope(mapVersion, group), POST /reports, incident creation, linking and option registration.

## Write failing tests first

Reject duplicate units, missing edges, unknown groups and cross-property report links. Verify 48 distinct units and 12 on B.

## Implementation

Freeze verified service edges. Require assigned technician attribution for options. Suggest related cases by building and service. Preserve reports when detached.

- `db/migrations/002-incidents.sql`
- `src/domain/scope.ts`
- `src/server/incidents.ts`
- `scripts/seed.ts`
- `tests/scope.test.ts`

## Definition of done

ALL resolves to 48. Each targeted choice resolves to B only. Stale maps block approval. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m02-topology`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(topology): seed harbor house and attach reports to verified maintenance scope
