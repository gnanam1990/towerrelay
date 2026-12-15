# Build M09 · Resilience

Work only on M09 in branch module/m09-resilience. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M09-resilience.md. Check the prior merge and current evidence first.

Prove the full scenario under network, privacy and accessibility failures. Start with two browser contexts, assigned crew, controlled fixture clock and provider stub. Deliver Repeatable release rehearsal and redacted evidence. Target files include tests/e2e/harbor.spec.ts, tests/e2e/offline.spec.ts, scripts/demo-reset.ts, docs/PROVEN.md.

1. Write and run failing tests. Revoke a session midstream, disconnect and replay, simulate stale generation, deny reset outside demo mode and check keyboard-only completion.
2. Run the browser matrix, exercise 50 revisions, inspect authorized payload snapshots and redact traces. Test rollback and reseed.
3. Check R08, R11, R12. No high-severity permission or false-closure failures. Document measured latency and every unsupported live dependency.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — test(resilience): prove the full scenario under network, privacy and accessibility failures. Return the evidence, PR status and remaining blockers.
