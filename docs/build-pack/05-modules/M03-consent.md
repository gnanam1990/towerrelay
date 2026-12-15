# M03 · Consent

Collect private continuous limits and exact entry grants. Covers R03, R06.

**Prerequisite** — Merged M02.

**Inputs** — Authenticated household, proposed windows and current revision.

**Outputs and interfaces** — PUT limit, PUT access, grant fingerprint and private receipt.

## Write failing tests first

Reject zero, decimals, forged units and expired grants. Accept null to clear. A different crew or time requires new consent.

## Implementation

Implement preview and confirm. Store only structured choices. Invalidate only changed grants. Show exact appointment before withdrawal.

- `db/migrations/003-consent.sql`
- `src/domain/grants.ts`
- `src/ui/PrivateLimit.tsx`
- `tests/consent.test.ts`

## Definition of done

Changing 5B's cap reveals no identity to neighbors. 7B can revoke 14:00 while keeping 10:00. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m03-consent`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(consent): collect private continuous limits and exact entry grants
