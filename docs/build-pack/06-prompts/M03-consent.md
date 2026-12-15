# Build M03 · Consent

Work only on M03 in branch module/m03-consent. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M03-consent.md. Check the prior merge and current evidence first.

Collect private continuous limits and exact entry grants. Start with authenticated household, proposed windows and current revision. Deliver PUT limit, PUT access, grant fingerprint and private receipt. Target files include db/migrations/003-consent.sql, src/domain/grants.ts, src/ui/PrivateLimit.tsx, tests/consent.test.ts.

1. Write and run failing tests. Reject zero, decimals, forged units and expired grants. Accept null to clear. A different crew or time requires new consent.
2. Implement preview and confirm. Store only structured choices. Invalidate only changed grants. Show exact appointment before withdrawal.
3. Check R03, R06. Changing 5B's cap reveals no identity to neighbors. 7B can revoke 14:00 while keeping 10:00.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(consent): collect private continuous limits and exact entry grants. Return the evidence, PR status and remaining blockers.
