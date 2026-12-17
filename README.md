# TowerRelay

One household can change a building's maintenance plan privately, and every affected home gets a say in when the job is truly finished.

TowerRelay coordinates a planned service interruption in an occupied building. Households set a private limit on how long they can be without water and give or withdraw entry for each visit. A deterministic planner checks the options the technician has cleared against those limits. The manager approves a plan, the crew records each visit, and the case closes only when every affected home confirms that service is back. OpenUI renders the decision panel each person acts on.

Built for the [OpenUI Buildathon "Burn the Chat"](https://www.burnthechat.com/), Application track, December 2026. See [HACKATHON.md](HACKATHON.md).

> **Synthetic property.** Harbor House, its 48 homes, crew and residents are fictional. The app does not control equipment or grant physical access, and every real-world plan needs a competent operator's approval.

## What it does

| Person | Sees | Can do |
|---|---|---|
| Building manager | The 12-floor cutaway, which homes are affected, which plans fit, why a plan is rejected, the follow-up queue | Approve a feasible plan, close the case at 12 of 12 confirmations |
| Water crew | The assigned job, which options fit ("Not usable yet" otherwise), entry answers, the work log | Offer a new authorized option, start a visit, record service returned or a failed return, complete the job |
| Household | Its own home only: the approved windows, its private limit, its entry visits | Set a private limit, allow or withdraw entry per visit, answer "Is your water back?" |

The story in the demo, all on one synthetic case:

1. Twelve homes in the B stack need a valve replacement. The planner recommends one 75-minute visit.
2. Home 5B privately says 60 minutes is its maximum. The plan switches to two 45-minute visits. Nobody else learns the figure or the reason.
3. The manager approves. Home 7B later withdraws entry for the 14:00 visit, so the plan no longer fits. The crew offers LATE, which keeps 10:00 and moves the second visit to 16:00. 7B allows 16:00, and the manager approves LATE.
4. The crew starts visit 1, records that service returned, then does visit 2 and completes the job.
5. Ten homes confirm, 9B says "still out", 12B does not answer. The case cannot close at 10 or 11 of 12. 9B gets a follow-up. Only at 12 of 12 can the manager close, and a later "still out" reopens the case without erasing the audit.

## How OpenUI is used

- `src/ui/library.tsx` defines an OpenUI component library with [`@openuidev/react-lang`](https://www.npmjs.com/package/@openuidev/react-lang): `Panel`, `Note`, `PlanComparison`, `WhyBlocked`, `SlotPicker`, `RecoveryCheck`, `NoOptions` and `WorkSteps`. Figures come from the host's projection, never from the generated program.
- `src/server/generate.ts` produces an OpenUI Lang program for each person's decision panel at each revision. It validates every program with `@openuidev/lang-core` before rendering: only library components, only the IDs and actions the role may use, one to four blocks with exactly one primary decision, notes without digits or links, at most 40 nodes, depth 6 and 12,000 characters.
- **Replay mode (the default and what the demo uses).** The program is built from the current case by a deterministic generator and validated by the same checks. The panel is labelled "Replay layout · live data": the layout is replayed, every figure is live.
- **Live mode.** With `GENERATION_MODE=live`, a model key and a model name, the server asks an OpenAI-compatible `/chat/completions` endpoint (Thesys by default) for the program, using the library's grammar as the system prompt. The request carries the references and actions the role may use plus role-safe facts from that person's own projection (option labels, visit counts and fit, their own visit windows), never another household's limit or unit. The model chooses which blocks to show, their order and a short note. Identical requests for the same revision share one model call, and a fallback is retried after 30 seconds. Invalid output, a timeout or an error falls back to replay, and a result for an old revision is discarded. The panel then reads "Generated live · live data".
- Every panel has a "View OpenUI Lang" disclosure that shows the exact program being rendered.
- Actions from the panel (`Review`, `PickSlot`, `OpenCheck`, `RequestOptions`, and `Work` for the crew's visit steps) go back to the host, which runs them through one authorized write path. The generated program can never write by itself.

## Quick start

Requirements: Node.js 22.12 or later and pnpm 10.34.9 (`corepack enable` installs the pinned pnpm). Windows, macOS and Linux all work. No database server is needed: PostgreSQL runs in-process through PGlite.

```bash
git clone https://github.com/gnanam1990/towerrelay.git
cd towerrelay
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm build
pnpm start
```

Open http://localhost:3000 and pick a seat. Open the manager, the crew and a home in separate tabs; each tab keeps its own seat and they sync live. On Windows PowerShell, use `Copy-Item .env.example .env.local` for the copy step.

For development with hot reload, run `pnpm dev` instead of the last two commands. If you serve on another port or host, set `APP_ORIGIN` to match, because writes are refused from any other origin.

To start the story again, use **Reset this sandbox** on the seat page.

## Configuration

`.env.example` documents every variable; the defaults run the demo.

| Variable | Default in `.env.example` | Meaning |
|---|---|---|
| `APP_ORIGIN` | `http://localhost:3000` | The public origin. Writes from any other origin are refused. |
| `APP_MODE` | `demo` | `demo` enables the seat picker and sandbox reset. `production` (the default when unset) disables both and requires invite links. |
| `DEMO_RESET_ENABLED` | `true` | Allows the reset button and `pnpm demo:reset`. Refused outside demo mode. |
| `PGLITE_DATA_DIR` | empty | Empty keeps the database in memory. A folder path persists it. |
| `GENERATION_MODE` | `replay` | `live` asks the model endpoint and falls back to replay on any failure. |
| `THESYS_API_KEY`, `MODEL_BASE_URL`, `MODEL_NAME`, `MODEL_TIMEOUT_MS` | empty, Thesys, empty, 8000 | Only used in live mode. The key stays on the server; `pnpm check:env` refuses any secret exposed with a `NEXT_PUBLIC_` prefix. |
| `TRUST_PROXY` | `false` | `true` only behind a proxy you control that sets `X-Forwarded-For`. Otherwise anonymous rate limits ignore forwarding headers. |

Never commit a filled `.env` file. `.gitignore` excludes every `.env*` except the example.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js development server, production build, production server |
| `pnpm test` | Unit, integration and component tests (Vitest) |
| `pnpm test:e2e` | Builds, starts a demo server on port 3100 and runs the Playwright specs |
| `pnpm lint` / `pnpm typecheck` | ESLint and `tsc --noEmit` |
| `pnpm check:env` | Validates the environment and refuses browser-exposed secrets |
| `pnpm seed` | Seeds Harbor House into `PGLITE_DATA_DIR` |
| `pnpm demo:reset` | Drops and reseeds a persistent sandbox (demo mode and reset flag only) |
| `pnpm check:release` | Release gate: required documents, placeholders, links, credentials, disclosure, OpenUI use |

## Architecture

- **Next.js App Router** serves the seat picker, the three role screens and a versioned JSON API under `/api/v1`.
- **One write path.** Every change (limit, entry answer, option, approval, work, recovery, close) goes through `executeCommand` in `src/server/commands.ts`. It locks the case row, authorizes the role, checks an idempotency key and the expected revision, applies the change, recomputes the plan and writes the revision, the audit event and the receipt in one transaction.
- **Role projections.** `src/server/projection.ts` builds a separate view per role from one snapshot. A household only ever receives its own home. Private limits never leave the planner, and only the manager sees household recovery answers.
- **Sync.** Server-sent events carry only the new revision number. Each screen refetches its own projection, polls every 10 seconds when the stream is down, and shows "Reconnecting" when its data may be stale.
- **Security.** Seat and invite sessions use HTTP-only cookies; only token hashes are stored. Writes need the same origin, a CSRF token and an idempotency key. Request bodies are size-limited and schema-validated, and seat, invite and reset requests are rate-limited.

Design decisions with their alternatives are in [docs/DECISIONS.md](docs/DECISIONS.md). Test evidence per module is in [docs/PROVEN.md](docs/PROVEN.md). The one-minute walkthrough is in [docs/demo.md](docs/demo.md).

## Tests

At release: 16 Vitest files with 187 tests, 89% statement coverage, and 9 Playwright end-to-end tests. They cover the full Harbor House story, offline catch-up, keyboard-only decisions and role privacy. CI runs lint, types, unit, build, end-to-end and `pnpm audit` on every pull request.

## Versions

Pinned in `package.json` and `pnpm-lock.yaml`:

| Package | Version |
|---|---|
| Node.js | 22.12 or later (tested on 22.23.1) |
| pnpm | 10.34.9 |
| Next.js | 16.4.6 |
| React / React DOM | 19.2.3 |
| TypeScript | 5.9.3 |
| @openuidev/react-lang / @openuidev/lang-core | 1.3.0 |
| @electric-sql/pglite | 0.6.3 |
| zod | 4.6.7 |
| Vitest | 5.1.2 |
| Playwright | 1.66.0 |

## Limitations

- **Live generation is unverified.** No model key was available while building, so every recorded run uses replay mode. Live mode is implemented and tested against a stub provider and a local HTTP server (valid, fenced, invalid and oversized output, provider errors, timeouts, stale revisions, shared calls), but it has not been run against the real Thesys endpoint. To try it, set `GENERATION_MODE=live`, `THESYS_API_KEY` and `MODEL_NAME` (for example `google/gemini-3.6-flash-free`).
- **One synthetic building and case.** The demo seeds Harbor House with one water-valve case and three technician-authorized options. There is no admin screen for creating buildings or cases; `createBuilding` and the invite flow exist in code and tests.
- **Single process.** PGlite and the event bus live in one Node.js process, so the app does not scale horizontally as is. A multi-instance deployment would need hosted PostgreSQL and a shared event channel.
- **No notifications outside the app.** Notices are recorded and shown in the app. There is no email, SMS or push delivery.
- **Contact happens offline.** The follow-up queue shows who still needs a visit; reaching them is up to the manager.
- **Browser coverage.** End-to-end tests run on Chromium. Layouts were checked at 320, 375 and 1440 px. Firefox, Safari and real screen readers were not tested.

## Attributions

- [OpenUI](https://github.com/thesysdev/openui) by Thesys: `@openuidev/react-lang` and `@openuidev/lang-core` (MIT).
- [Next.js](https://nextjs.org/) and [React](https://react.dev/) (MIT).
- [PGlite](https://pglite.dev/) by ElectricSQL (Apache-2.0 and PostgreSQL licenses).
- [Zod](https://zod.dev/) (MIT), [Vitest](https://vitest.dev/) (MIT), [Playwright](https://playwright.dev/) (Apache-2.0), [Testing Library](https://testing-library.com/) (MIT).
- All building, household and crew data is synthetic and written for this project.

## License

[MIT](LICENSE)
