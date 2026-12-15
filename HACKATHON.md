# TowerRelay · Burn the Chat

Built for the [OpenUI Buildathon "Burn the Chat"](https://www.burnthechat.com/), held online December 8–20, 2026. Track: **Application**.

## One line

One household can change a building's maintenance plan privately, and every affected home gets a say in when the job is truly finished.

## What we built

TowerRelay replaces the group chat a building uses during a planned water shutdown with one decision panel per person. OpenUI renders that panel for the manager, the crew and each household, and every action in it goes through one authorized write path. A household's private limit changes the recommended plan without anyone learning the figure. Access withdrawn mid-plan blocks the plan until the crew offers an alternative and the household agrees. The job is not "done" when the crew says so: each affected home confirms service is back, and the case closes only at 12 of 12.

The full description, setup steps, exact versions and architecture are in [README.md](README.md).

## How OpenUI is used

- A component library defined with `@openuidev/react-lang` (`src/ui/library.tsx`): `Panel`, `PlanComparison`, `SlotPicker`, `RecoveryCheck`, `NoOptions`.
- OpenUI Lang programs are validated with `@openuidev/lang-core` before rendering (`src/server/generate.ts`): library components only, the role's allowed IDs and actions only, size and depth limits.
- Panel actions (`Review`, `PickSlot`, `OpenCheck`, `RequestOptions`) return to the host and become authorized commands. Figures always come from the host, never from the program.

## Honest disclosure

| Part | Status |
|---|---|
| Building, homes, crew, residents and the water case | Synthetic. Harbor House is fictional. |
| Layout generation in the demo | Replay: a deterministic generator builds the OpenUI program from the live case, and the same validator checks it. The panel says "Replay layout · live data". |
| Live model generation | Implemented and tested against a stub provider. Not run against the real endpoint, because no model key was available during the build. |
| Figures, plans, permissions, answers | Live: computed by the server from the current revision. |
| Time of day | Visit windows are fixed fixture times. The demo does not wait for the clock; the crew records each visit when the presenter clicks. |
| Household answers in the demo video | Driven by the presenter from household seats (and by the e2e test through the same API). No answers are pre-seeded. |

## Links

| Asset | Where |
|---|---|
| Repository | https://github.com/gnanam1990/towerrelay |
| Demo walkthrough | [docs/demo.md](docs/demo.md) |
| Decisions | [docs/DECISIONS.md](docs/DECISIONS.md) |
| Test evidence | [docs/PROVEN.md](docs/PROVEN.md) |

## Team

Built by [gnanam1990](https://github.com/gnanam1990).

## License

[MIT](LICENSE)
