# Build M10 · Release

Work only on M10 in branch module/m10-release. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M10-release.md. Check the prior merge and current evidence first.

Deliver a reproducible Application submission candidate. Start with green ci, verified demo, proof ledger and final public links if approved. Deliver README, HACKATHON.md, release manifest and submission drafts. Target files include README.md, HACKATHON.md, docs/demo.md, scripts/check-release.ts, tests/release.test.ts.

1. Write and run failing tests. Fail release on broken links, credentials, unresolved public placeholders, unlabelled simulation or missing proof of OpenUI use.
2. Record the one-minute script with consent. Verify repository and video signed out. Compare claims with evidence. Prepare release notes and public drafts.
3. Check R12. All assets open independently. After explicit authorization and merge tag v0.1.0. Posting and submission are separate owner actions.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — docs(release): deliver a reproducible application submission candidate. Return the evidence, PR status and remaining blockers.
