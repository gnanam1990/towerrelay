# M00 · Foundation

Bootstrap a reproducible workspace and a real OpenUI feasibility check. Covers R11, R12.

**Prerequisite** — Owner-approved workspace and publication policy.

**Inputs** — Empty workspace, sponsor sample and an authorized provider if available.

**Outputs and interfaces** — A locked installation, CI, redacted S1 and S3 evidence and a synthetic demo boundary.

## Write failing tests first

Fail on leaked server variables and a missing demo-mode guard. A tiny comparison should render and emit exactly one action.

## Implementation

Pin reviewed versions. Add lint, typecheck, test, test:e2e and build scripts. Set up CI and exercise S1 and S3 before visual work.

- `package.json`
- `.github/workflows/ci.yml`
- `.github/pull_request_template.md`
- `scripts/check-env.ts`
- `tests/smoke.spec.ts`

## Definition of done

A clean install reproduces an interactive renderer fixture. Record live-provider status accurately. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m00-foundation`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(foundation): bootstrap a reproducible workspace and a real openui feasibility check
