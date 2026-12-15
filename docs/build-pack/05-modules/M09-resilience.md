# M09 · Resilience

Prove the full scenario under network, privacy and accessibility failures. Covers R08, R11, R12.

**Prerequisite** — Merged M08.

**Inputs** — Two browser contexts, assigned crew, controlled fixture clock and provider stub.

**Outputs and interfaces** — Repeatable release rehearsal and redacted evidence.

## Write failing tests first

Revoke a session midstream, disconnect and replay, simulate stale generation, deny reset outside demo mode and check keyboard-only completion.

## Implementation

Run the browser matrix, exercise 50 revisions, inspect authorized payload snapshots and redact traces. Test rollback and reseed.

- `tests/e2e/harbor.spec.ts`
- `tests/e2e/offline.spec.ts`
- `scripts/demo-reset.ts`
- `docs/PROVEN.md`

## Definition of done

No high-severity permission or false-closure failures. Document measured latency and every unsupported live dependency. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m09-resilience`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — test(resilience): prove the full scenario under network, privacy and accessibility failures
