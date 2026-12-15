# M07 · Building

Link cutaway, accessible floor list and mobile actions. Covers R08.

**Prerequisite** — Merged M06.

**Inputs** — Role projections, selected option, viewport and motion preference.

**Outputs and interfaces** — Shared selection and labels for cutaway, table and detail drawer.

## Write failing tests first

Assert 12 affected labels and 36 unaffected. Keyboard and WebGL-disabled paths must offer equivalent actions. No neighbor status in resident HTML.

## Implementation

Use instanced unit geometry with stable labels. Mirror selection into the list. Load 3D lazily and respect reduced motion.

- `src/ui/Tower.tsx`
- `src/ui/FloorList.tsx`
- `src/ui/Impact.tsx`
- `tests/building.spec.ts`

## Definition of done

Manager and phone remain synchronized. 320px layout has no clipped controls. All actions remain usable without a canvas. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m07-building`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(building): link cutaway, accessible floor list and mobile actions
