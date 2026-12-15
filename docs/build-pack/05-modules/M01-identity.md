# M01 · Identity

Enforce organization, property, role and unit boundaries. Covers R01, R11.

**Prerequisite** — Merged M00.

**Inputs** — Two synthetic buildings with repeated unit codes.

**Outputs and interfaces** — requireMembership(session, incidentId, action) and scoped read projections.

## Write failing tests first

An invite fails on second use. A resident cannot read the same unit code in another building. Revoked SSE access stops.

## Implementation

Create membership and session stores. Hash invite tokens. Add policy tests for residents, manager and assigned crew. Bind fixture roles exclusively to demo mode.

- `db/migrations/001-identity.sql`
- `src/server/auth.ts`
- `src/server/projection.ts`
- `tests/identity.test.ts`

## Definition of done

No cross-tenant bytes in snapshots, caches or events. Repeat with a revoked invite. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m01-identity`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(identity): enforce organization, property, role and unit boundaries
