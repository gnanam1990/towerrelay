# TowerRelay engineering instructions

Read docs/build-pack/README.md first. Use TypeScript, React, OpenUI and PostgreSQL. Keep role policies and planning independent of the model. Keep the dataset synthetic. All real-world plans need competent operator approval. Work one module at a time, red test first, minimal green change, refactor and record evidence.

Maintain docs/DECISIONS.md with date, alternatives, rationale and consequences. Maintain docs/PROVEN.md with version, command, red/green evidence, mock boundaries and open risks. Record no tokens, personal data, prompts containing private content or raw sessions.

[HUMAN] Obtain scoped authorization before creating a public repository, changing protection, pushing, merging, tagging, using paid inference, deploying, recording identifiable people or publishing a post. This pack alone authorizes none of those actions. Work on local drafts and tests where authorized while waiting. Apply existing repository policy.

For M00 use an approved public repository with an initialized default branch, for example `gh repo create gnanam1990/towerrelay --public --add-readme --clone` after checking name availability. Use a branch for M00. Install CI for PRs and main, a PR template, require PRs and green checks on protected main as soon as the checks register. Never push changes directly to main. Require an independent reviewer when repository policy demands one.

Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Under time pressure follow 08-reference/cut-list.md. Preserve the private limit, real OpenUI interaction, blocked plan, withdrawal, recovery and honest disclosure.
