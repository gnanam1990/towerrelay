# TowerRelay
**Burn the Chat · Application track · Build pack 1.0 · 15 December 2026**

A technician finishes a water repair. A resident on floor nine still has no water. TowerRelay keeps the case open, shows who needs follow-up and lets a building renegotiate the next interruption privately.

## Start a new build

1. Place the contents of this folder in docs/build-pack/ in a fresh workspace. Keep the structure intact.
2. Copy [CLAUDE.md](CLAUDE.md) to the repository root after checking for existing instructions. Merge instructions if a file exists.
3. Paste [the bootstrap prompt](06-prompts/00-bootstrap.md) in a fresh coding session. Approve external actions only when ready.
4. Work through the numbered modules. Each has one paired prompt. Capture red and green tests and evidence before moving on.

## Reading order

- [Event and judging](00-context/01-hackathon-brief.md) · [OpenUI implementation notes](00-context/02-sponsor-docs-digest.md) · [Evidence](00-context/03-research-evidence.md) · [Reuse](00-context/04-builder-assets.md) · [Validation gaps](00-context/05-feasibility-and-gaps.md)
- [Product requirements](01-PRD.md) · [Technical design](02-TDD.md) · [Test-first plan](03-TEST-PLAN.md) · [Visual and interaction specification](04-UIUX-SPEC.md)
- [Timed demo](07-demo-and-submission/demo-script.md) · [Entry checklist](07-demo-and-submission/submission-checklist.md) · [Delivery schedule](08-reference/day-plan.md) · [48-home fixture](08-reference/fixtures/harbor.json) · [Policy cases](08-reference/fixtures/cases.json)
- [Index of every module and prompt](05-modules/INDEX.md) · [Product expansion](08-reference/roadmap.md)

## Evidence boundary

This is a specification. Only fixture arithmetic, documentation and packaging checks have been exercised. All people, permissions, schedules, costs and service outcomes in the demo are fictional. A building operator must supply the actual map, authorized alternatives and entry arrangements. No application, deployment, account, public repo or competition entry is included. The build must label live generation, fixture replay and simulated building actions separately.

Never infer a safe repair from geometry. Never count silence as permission or recovery. Never publish an occupant's private constraint. Never let generated UI make an authoritative decision.
