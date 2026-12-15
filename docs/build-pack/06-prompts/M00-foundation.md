# Build M00 · Foundation

Work only on M00 in branch module/m00-foundation. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M00-foundation.md. Check S1 and S3 in the feasibility audit and repository permissions first.

Bootstrap a reproducible workspace and a real OpenUI feasibility check. Start with empty workspace, sponsor sample and an authorized provider if available. Deliver A locked installation, CI, redacted S1 and S3 evidence and a synthetic demo boundary. Target files include package.json, .github/workflows/ci.yml, .github/pull_request_template.md, scripts/check-env.ts, tests/smoke.spec.ts.

1. Write and run failing tests. Fail on leaked server variables and a missing demo-mode guard. A tiny comparison should render and emit exactly one action.
2. Pin reviewed versions. Add lint, typecheck, test, test:e2e and build scripts. Set up CI and exercise S1 and S3 before visual work.
3. Check R11, R12. A clean install reproduces an interactive renderer fixture. Record live-provider status accurately.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(foundation): bootstrap a reproducible workspace and a real openui feasibility check. Return the evidence, PR status and remaining blockers.
