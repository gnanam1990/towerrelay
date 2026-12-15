# M10 · Release

Deliver a reproducible Application submission candidate. Covers R12.

**Prerequisite** — Merged M09.

**Inputs** — Green CI, verified demo, proof ledger and final public links if approved.

**Outputs and interfaces** — README, HACKATHON.md, release manifest and submission drafts.

## Write failing tests first

Fail release on broken links, credentials, unresolved public placeholders, unlabelled simulation or missing proof of OpenUI use.

## Implementation

Record the one-minute script with consent. Verify repository and video signed out. Compare claims with evidence. Prepare release notes and public drafts.

- `README.md`
- `HACKATHON.md`
- `docs/demo.md`
- `scripts/check-release.ts`
- `tests/release.test.ts`

## Definition of done

All assets open independently. After explicit authorization and merge tag v0.1.0. Posting and submission are separate owner actions. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m10-release`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — docs(release): deliver a reproducible application submission candidate
