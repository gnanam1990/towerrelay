# Build M07 · Building

Work only on M07 in branch module/m07-building. Read the root CLAUDE.md, docs/build-pack/01-PRD.md, 02-TDD.md, 03-TEST-PLAN.md, 04-UIUX-SPEC.md and docs/build-pack/05-modules/M07-building.md. Check the prior merge and current evidence first.

Link cutaway, accessible floor list and mobile actions. Start with role projections, selected option, viewport and motion preference. Deliver Shared selection and labels for cutaway, table and detail drawer. Target files include src/ui/Tower.tsx, src/ui/FloorList.tsx, src/ui/Impact.tsx, tests/building.spec.ts.

1. Write and run failing tests. Assert 12 affected labels and 36 unaffected. Keyboard and WebGL-disabled paths must offer equivalent actions. No neighbor status in resident HTML.
2. Use instanced unit geometry with stable labels. Mirror selection into the list. Load 3D lazily and respect reduced motion.
3. Check R08. Manager and phone remain synchronized. 320px layout has no clipped controls. All actions remain usable without a canvas.
4. Record commands, results, simulations and remaining risks. Keep private data and keys out of logs.
5. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Commit suggestion — feat(building): link cutaway, accessible floor list and mobile actions. Return the evidence, PR status and remaining blockers.
