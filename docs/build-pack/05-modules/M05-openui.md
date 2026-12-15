# M05 · OpenUI

Generate a contextual decision surface with OpenUI. Covers R05.

**Prerequisite** — Merged M04.

**Inputs** — Authorized decision context and registered component library.

**Outputs and interfaces** — POST view, validated Renderer program and allowlisted callback adapter.

## Write failing tests first

Reject unknown IDs, unsupported components, a forged approval and truncated streams. A valid comparison must support one actual callback.

## Implementation

Construct library and prompt. Validate context and output. Bind authoritative values in host components. Gate patches by revision. Add labeled fallback.

- `src/server/generate.ts`
- `src/ui/library.tsx`
- `src/ui/DecisionPanel.tsx`
- `tests/openui.contract.test.ts`

## Definition of done

A captured real program changes the decision controls. Invalid output never changes the case. If provider is unavailable log S1 as open. Capture sanitized proof and unresolved assumptions in the evidence ledger.

## Ship it

Branch `module/m05-openui`. Use a dedicated module branch. Run pnpm lint, pnpm typecheck, pnpm test, pnpm test:e2e, pnpm build and pnpm audit. Review staged changes and secrets. With authorization, push the branch and run `gh pr create` with test evidence, `gh pr checks --watch`, then `gh pr diff` against the acceptance criteria. Resolve failures before an authorized `gh pr merge --squash --delete-branch`. Never push directly to main, merge red checks or start another module before this one merges. Tag the final release only after approval.

Suggested commit — feat(openui): generate a contextual decision surface with openui
