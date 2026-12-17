# Proven

What has actually been run, with the command, red and green evidence, mock boundaries and open risks. Nothing here records keys, personal data or raw prompts.

Environment for every entry unless noted: Windows 11, Node 22.23.1, pnpm 10.34.9, `APP_MODE=demo`, `GENERATION_MODE=replay`, no model key present.

## M00 · Foundation (R11, R12)

| Step | Command | Result |
|---|---|---|
| Red | Implementations of `src/server/env.ts` and `src/ui/library.tsx` replaced with empty stubs, `pnpm test` | 10 of 11 tests failed for the intended reasons (missing env validation, missing demo guard, no renderer output, no action) |
| Green | `pnpm test` | 2 files, 11 tests passed |
| Lint | `pnpm lint` | clean |
| Types | `pnpm typecheck` | clean |
| Build | `pnpm build` | Next 16.4.6 production build, routes `/`, `/lab`, `/api/health` |
| Browser | `E2E_SKIP_BUILD=1 pnpm test:e2e` | 2 passed: health reports demo mode without settings; clicking the generated Review button in `/lab` delivered exactly one `Review {"optionId":"SPLIT"}` action to the host |
| Audit | `pnpm audit` | no known vulnerabilities |

**What this proves.** A clean install renders an OpenUI Lang program through `@openuidev/react-lang` 1.3.0 with a registered component library, and a generated button reaches the host through `onAction` exactly once. A secret with a `NEXT_PUBLIC_` prefix fails validation, the env module refuses to load in a browser, and demo-only features throw outside demo mode.

**Mock boundaries.** The `/lab` program is a fixed fixture, not model output. Figures come from a hard-coded host object.

**Open.** S1 (live model access): no key on the build machine, not exercised. S3 (real-time host): exercised in M06.

## M01 · Identity (R01, R11)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/identity.test.ts` before `auth.ts`, `db.ts`, `buildings.ts`, `projection.ts` existed | suite failed to load: `Cannot find package '@/server/auth'` |
| Green | `pnpm test` | 3 files, 26 tests passed (15 identity tests) |
| Lint, types | `pnpm lint`, `pnpm typecheck` | clean |
| Browser, build, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** Against a real migrated PostgreSQL (PGlite) instance: an invite redeems once and then fails; expired invites and invites of revoked memberships fail; only SHA-256 hashes of invite and session tokens are stored; a revoked session or membership stops resolving and fails the stream heartbeat; a resident reads only their own unit, and the same unit code in another building is not found; a manager's directory contains no bytes of the other building; each role may perform only its own actions, and an unassigned crew sees the job as not found.

**Mock boundaries.** Buildings, organizations and memberships are synthetic. Sessions are created through the real invite path.

**Open.** Event-stream revocation end to end is exercised in M06 on top of `isSessionActive`.

## M02 · Topology and cases (R02, R03)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/scope.test.ts` before `domain/scope.ts`, `domain/time.ts`, `server/incidents.ts` and `server/seed.ts` existed | suite failed to load: missing modules |
| Green | `pnpm test` | 4 files, 50 tests passed (24 topology and case tests, including review fixes) |
| Lint, types | `pnpm lint`, `pnpm typecheck` | clean |
| Browser, build, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** A service map with a duplicate unit, an empty group, an unknown unit or an unmapped unit is refused. Scope resolves only against the incident's frozen map version: a stale version returns 409 and an unknown group returns 400. Harbor seeds 48 homes; group `ALL` affects 48 and group `B` affects 12. Reports are private to their author, suggest active cases for the same service and can be linked and detached with history kept. Options are immutable, attributed to the registering technician, and refuse entries for unaffected units or at a time that is not a window start. Local windows convert to UTC in `Asia/Kolkata`; nonexistent or ambiguous local times are refused.

**Mock boundaries.** The Harbor building, map and options come from the synthetic fixture in `docs/build-pack/08-reference/fixtures/harbor.json`.

**Open.** None for this module.

Review follow-up on PR #3: map publication and case creation now run in one transaction (`withTransaction`), group lookup ignores inherited object keys, report links keep an append-only `report_link_event` history, and local times repeated at a fall-back clock change are refused like skipped ones. Each has a regression test.

## M03 · Consent (R03, R06)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/consent.test.ts tests/private-limit.test.tsx` before `domain/grants.ts`, `server/consent.ts` and `ui/PrivateLimit.tsx` existed | both suites failed to load: missing modules |
| Green | `pnpm test` | 6 files, 78 tests passed (28 consent and private-limit tests) |
| Lint, types | `pnpm lint`, `pnpm typecheck` | clean |
| Browser, build, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** A private limit accepts whole minutes 1–1440 or null to clear and rejects 0, decimals, strings and out-of-range values with 400. Only residents may set one; every change is appended to a history. 5B's limit never appears in a neighbour's view or in the manager's access overview. A grant covers one unit, service, crew and exact 15-minute entry; any change needs fresh consent, and requested, withdrawn or expired grants cover nothing. 7B withdraws 14:00 while 10:00 stays granted; 5B acting on 7B's grant gets 404; an expired grant gets 409. Registering LATE asks 7B for a new g960 grant and keeps g600; reusing g840 for 16:00 is refused with 409 and stores nothing. The limit control previews before saving, never auto-submits, explains invalid input inline, clears explicitly and keeps the draft when saving fails.

**Mock boundaries.** Seeded grants g540, g600 and g840 for 7B are set to granted by the synthetic Harbor story.

**Open.** HTTP routes, CSRF and idempotency for these writes arrive with the command pipeline in M06.

## M04 · Planner (R04)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/planner.test.ts tests/planner.property.test.ts` before `domain/intervals.ts` and `domain/rank.ts` existed | both suites failed to load: `Cannot find package '@/domain/intervals'` |
| Green | `pnpm vitest run tests/planner.test.ts tests/planner.property.test.ts` | 2 files, 25 tests passed |
| Full suite, lint, types | `pnpm test`, `pnpm lint`, `pnpm typecheck` | green, clean |
| Browser, build, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** Every row of `08-reference/fixtures/cases.json` (P1–P11) yields its expected recommendation, including the blocked rows. Harbor figures hold: ALL 48 homes and 4,320 home-minutes, ONE 12 homes and 900, SPLIT 12 homes, 1,080 and a 45-minute longest outage. A cap equal to the longest outage passes. Adjacent windows merge, so they cannot evade a cap, and a split without a verified return counts the gap as outage. A missing, requested, withdrawn or foreign-crew grant leaves an option awaiting access. Malformed packages are rejected before ranking, and ties break on the stable option ID. Property runs (seeded, 1,000 cases) show that shuffled or duplicated intervals and shuffled options never change the ranking, and that no recommendation exceeds a cap.

**Mock boundaries.** Pure functions; no database or model.

**Open.** None for this module.

## M05 · OpenUI decision panel (R05)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/openui.contract.test.ts tests/decision-panel.test.tsx` before `server/generate.ts` and `ui/DecisionPanel.tsx` existed | both suites failed to load |
| Green | same command | 2 files passed |
| Route bundling | `pnpm build` with a route importing the generator | compiled; the first attempt failed because the client library used `createContext`, fixed by the renderer-free spec (D12) |
| Full suite, lint, types | `pnpm test`, `pnpm lint`, `pnpm typecheck` | green, clean |
| Browser, build, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** The system prompt comes from the library and the generation preamble. Each replay program parses with no errors, unresolved or orphaned statements and passes the validator. The validator refuses oversized, truncated or malformed output; a root other than `Panel`; components outside the panel's allowlist; references not in the request; a recommendation that is not feasible; unoffered or mismatched actions; URLs or markup in text; and trees over 40 nodes or 6 levels. Built-in `@OpenUrl` and `@ToAssistant` are refused by allowlist. A provider error or invalid output falls back to the replay program with a reason, and a revision that changes during generation returns 409. The rendered panel shows the host's figures, never the model's, and each action reaches the host as a typed event.

**Mock boundaries.** The live model is a stub function; no network call is made in tests.

**Open.** S1 live generation is unproven: there is no provider key on this machine. Replay is the default and is labelled in the UI.

## M06 · Coordination (R06, R07)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/approval.integration.test.ts` before `server/commands.ts` existed | `Cannot find package '@/server/commands'` |
| Green | `pnpm vitest run tests/approval.integration.test.ts tests/api.integration.test.ts` | 2 files, 19 tests passed |
| Production build | `pnpm build` | 13 API routes compiled, no warnings |
| Full suite, lint, types | `pnpm test`, `pnpm lint`, `pnpm typecheck` | 12 files, 154 tests, clean |
| Browser, audit | CI `verify` job on the PR | see PR checks |

**What this proves.** A private 60-minute limit moves the recommendation from ONE to SPLIT, and a 40-minute limit blocks the case, with neither figure in the manager's projection. An exact retry returns the original receipt and records one event and one set of notices; a reused key with another body is refused. A stale revision returns 409 with the current revision. In a race between an approval and a withdrawal at the same revision, exactly one wins. A withdrawal supersedes the approved SPLIT and sends cancellations, an old approval cannot revive it, and LATE with a fresh grant is approved with "changed" notices (12 planned, 12 cancelled, 12 changed). Only managers approve. A resident's projection holds only their own home. Over HTTP, a missing cookie gives 401, a foreign origin or missing CSRF token gives 403, and the view route serves a validated replay panel for the current revision and 409 for an old one.

**Mock boundaries.** PGlite in memory. Route handlers are called directly with `Request` objects; SSE delivery is exercised through the in-process bus.

**Open.** Single-process event bus: a multi-instance deployment would need Postgres LISTEN/NOTIFY. Throttling is per process.

## M07 · Building views (R08, R09)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/building.test.tsx` before `ui/Impact.tsx` existed | suite failed to load |
| Red (bug) | new `decision-panel` test picking the second visit | `onAction` not called; fixed in D16 |
| Green | `pnpm vitest run` | 13 files, 163 tests passed |
| End to end | `pnpm build` then `E2E_SKIP_BUILD=1 pnpm test:e2e` | 5 passed: building, live sync, approval sheet, smoke |
| Lint, types, audit | `pnpm lint`, `pnpm typecheck`, `pnpm audit --prod` | clean, no known vulnerabilities |
| Manual browser pass | production server on Windows, manager and 5B in two tabs | 5B's private 60-minute limit moved the manager to Two visits within one sync, with "Exceeds a private household limit" and no unit or figure; approval sheet confirmed revision 3 and notified 12 homes |

**What this proves.** The cutaway labels 12 affected and 36 unaffected homes in words and symbols. Each home can be selected with Enter, and the floor list offers the same 48 homes. Manager, crew and home screens stay in step through SSE with a polling fallback. The approval sheet closes with Escape and confirms a specific revision. A resident page contains no other home's code.

**Mock boundaries.** E2E runs against the real production build with PGlite in memory and replay layouts.

**Open.** Visual review at 320 px was done by CSS rules and a manual check, not by screenshot diffs.

## M08 · Restoration (R09, R10)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/recovery.test.ts` before `domain/recovery.ts` existed | `Cannot find package '@/domain/recovery'` |
| Green | `pnpm vitest run` | 14 files, 174 tests passed |
| End to end | `pnpm build` then `E2E_SKIP_BUILD=1 pnpm exec playwright test`, twice | 6 passed both times, including the full Harbor House story |
| Lint, types, audit | `pnpm lint`, `pnpm typecheck`, `pnpm audit --prod` | clean, no known vulnerabilities |
| Visual check | Playwright screenshots at 1440, 375 and 320 px | crew work log, manager follow-up queue, household check and sheet reviewed; no clipping at 320 px |

**What this proves.** Work cannot start before approval or from a manager or resident. The second visit cannot start before the first records a return; completion is refused while any visit lacks one; a failed return pauses the job and blocks the next start. A withdrawal mid-job pauses work and keeps completed visits. Homes outside the plan cannot answer, and nobody can answer before completion. With 10 restored, 9B still out and 12B silent, 9B has a follow-up, 12B is "no reply", and closing fails at 10 and at 11 confirmations. Closing succeeds only at 12 of 12. A later "still out" from 9B reopens the case with history `restored, still_out` and the earlier close still in the audit. A resident's projection never names another home.

**Mock boundaries.** PGlite in memory for unit tests. The e2e drives the real production build; household answers go through the real demo seat, CSRF and idempotency path.

**Found while testing.** The e2e helper ignored a 429 from the seat route and sent 9B's answer as 11B. The helper now fails on any seat error, and the shared demo seat bucket was raised (D17).

## M09 · Resilience (R08, R11, R12)

| Step | Command | Result |
|---|---|---|
| Red | `E2E_SKIP_BUILD=1 pnpm exec playwright test tests/e2e/offline.spec.ts tests/e2e/harbor.spec.ts` before the fixes | offline: header still said "Synced" while offline, no catch-up; keyboard: focus fell to `<body>` after approval (failed 4 of 4 repeated runs) |
| Green | same, with `--repeat-each=5` for the keyboard spec | 10 of 10 passed |
| Unit and integration | `pnpm vitest run` | 15 files, 179 tests passed |
| End to end | `pnpm build` then `E2E_SKIP_BUILD=1 pnpm exec playwright test`, three runs | 9 passed each time |
| Lint, types, audit | `pnpm lint`, `pnpm typecheck`, `pnpm audit --prod` | clean, no known vulnerabilities |
| Reset guard | `pnpm demo:reset` without demo flags, then with `APP_MODE=demo DEMO_RESET_ENABLED=true` on a scratch folder | refused with exit 1, then reseeded at revision 0 |

**What this proves.**
- 50 consecutive revisions leave a gapless audit (revisions 1–50 in order), the expected plan, and no unit code or private figure in the event log (`tests/resilience.test.ts`).
- A second building's manager gets 404 for the first building's case, on reads and on writes.
- A retried write after a lost response returns the original receipt and records one event.
- After private answers, the resident payload names no other home, the crew payload carries no private figure or limit field, and the manager payload carries no private figure.
- An offline manager keeps the last plan on screen, the header says "Reconnecting", and on reconnect the screen catches up to the plan changed by a household while it was away.
- A household and the manager complete the limit and approval flows with Tab and Enter alone; focus lands on the result.
- Reset is refused from another origin (403), outside demo mode, and without the reset flag.
- Covered by earlier modules and still green: session revoke ends the stream and later reads (M01 `identity.test.ts`), a stale or failed live generation falls back to replay and never renders a stale revision (M04 `openui.contract.test.ts`).

**Measured latency.** Production build (`next start`) on the development laptop, demo mode, in-memory PGlite, 50 requests each through the real seat, CSRF and idempotency path:

| Request | p50 | p95 |
|---|---|---|
| `GET /api/v1/incidents/:id` (manager projection) | 14 ms | 19 ms |
| `PUT /api/v1/incidents/:id/limit` | 17 ms | 20 ms |

The in-process 50-revision test keeps p95 under a 500 ms bound so it does not flake on slower CI machines.

**Unsupported live dependencies.** No Thesys/OpenUI model key exists on this machine, so live generation (S1) is unverified; every layout in the demo is the replay layout over live data, labelled as such. No hosted deployment, no email or SMS delivery of notices, and no real building data.

**Mock boundaries.** Unit and integration tests use in-memory PGlite. E2E uses the production build on port 3100 with Playwright's offline switch for network loss. Browser matrix: Chromium only; widths 320, 375 and 1440 px were checked by screenshot in M07 and M08.

**Open risks.** Firefox and Safari not run. Screen reader announcements checked by role and live region in tests, not with a real screen reader.

## M10 · Release (R12)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm vitest run tests/release.test.ts` before `scripts/check-release.ts` existed | `Cannot find module '../scripts/check-release'` |
| Red on the repo | `pnpm check:release` before the release documents | HACKATHON.md, docs/demo.md and LICENSE missing; README did not disclose synthetic data or replay generation |
| Green | `pnpm vitest run` | 16 files, 187 tests passed (8 new release checks) |
| Release gate | `pnpm check:release` (also a CI step now) | passed |
| Clean install | Fresh clone of `module/m10-release`, then exactly the README quick start: `pnpm install --frozen-lockfile`, copy `.env.example` to `.env.local`, `pnpm build`, `pnpm start` | health reports demo mode with replay; a scripted browser reset the sandbox, opened the manager and Home 5B seats, set 60 minutes, and the manager's plan switched to two visits |
| End to end | `E2E_SKIP_BUILD=1 pnpm exec playwright test` | 9 passed |
| Lint, types, audit | `pnpm lint`, `pnpm typecheck`, `pnpm audit --prod` | clean, no known vulnerabilities |

**What the release gate checks.** Required documents exist; README, HACKATHON.md and docs/demo.md have no placeholders and no broken relative links; no tracked text file outside `node_modules` and the build pack holds something shaped like a credential; the README says the data is synthetic and discloses replay generation; `@openuidev/react-lang` is a dependency and the component library uses it. External links are not fetched, so the check runs offline.

**Mock boundaries.** None for the release check; it reads the working tree. The clean-install check ran on the development laptop, not on a separate machine.

**Open, owner actions.** Recording the one-minute video, the X post and the submission form are owner actions and were not done. Live generation (S1) stays unverified without a model key. Tag `v0.1.0` after this module merges.

## M11 · Live OpenUI (D19)

| Step | Command | Result |
|---|---|---|
| Red | `pnpm exec vitest run tests/openui.panels.test.ts tests/live-model.test.ts tests/views.test.ts tests/decision-panel.test.tsx` before the implementation | 40 new tests failed: unknown `Note`/`WhyBlocked`/`WorkSteps`, no facts, no `ViewCache`, no `extractProgram`, generic `@ToAssistant`/`@OpenUrl` sections still in the prompt |
| Green | `pnpm exec vitest run` | 19 files, 234 tests passed |
| Review fixes | 14 more red tests for the code review's findings (visit order and completeness, titles, repeated options, cache order, 409 refresh, focus while updating), then green | 20 files, 248 tests passed |
| PR review fixes | 2 red unit tests (replay notes) and a red e2e check (approved plan after completion), then green | 20 files, 250 tests passed; 9 e2e passed |
| Live client | `tests/live-model.test.ts` against a local `node:http` server | request shape, fenced replies, HTTP 429, empty content, oversized body and timeout all behave as specified |
| End to end | `pnpm build`, then `E2E_SKIP_BUILD=1 pnpm test:e2e` | 9 passed; the restoration story now runs the crew's visits through the generated `WorkSteps` panel |
| Lint, types | `pnpm lint`, `pnpm typecheck` | clean |

**What is proven.** Facts reach the model only from the member's own projection (resident facts hold no limit and no unit code; crew facts hold only the masked reason). Notes cannot carry digits or links. `WhyBlocked` cannot list an option that fits. A panel has one to four blocks and exactly one primary. Identical live requests share one model call; fallbacks are retried after 30 s; a revision change still discards the result.

**Mock boundaries.** The model is a stub or a local HTTP server. No call reached the real Thesys endpoint.

**Open, owner actions.** Run live mode once with a free key (`GENERATION_MODE=live`, `THESYS_API_KEY`, `MODEL_NAME=google/gemini-3.6-flash-free`) and record the result here before claiming live generation in the video or post.
