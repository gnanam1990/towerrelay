# Decisions

Each entry records the date, the alternatives considered, the rationale and the consequences.

## D01 · 2026-12-15 · Repository and publication authority

- **Decision.** Create the public repository `gnanam1990/towerrelay`, push module branches, open PRs, squash-merge green PRs and protect `main`.
- **Alternatives.** Keep the work local until each action is approved one at a time.
- **Rationale.** The owner gave written authorization on 2026-12-15 for the full build, the public repository, the About text, topics, PRs, merges, CI and branch protection. That authorization satisfies the pack's [HUMAN] gates for those actions only.
- **Consequences.** Posting on social networks, submitting the hackathon form, paid inference, paid hosting and purchases remain owner actions. None are performed here.

## D02 · 2026-12-15 · Dependency baseline

- **Decision.** Pin the versions of the reviewed OpenUI sample: Next 16.4.6, React 19.2.3, `@openuidev/react-lang` 1.3.0 (with `@openuidev/lang-core` 1.3.0), Zod 4.6.7. TypeScript 5.9.3, ESLint 9.39.2, Vitest 5.1.2, Playwright 1.66.0. pnpm 10.34.9, Node 22.
- **Alternatives.** Latest Next 16.5.1 and React 19.3.1; TypeScript 7.0.2.
- **Rationale.** The pack names the sample's manifest as the reviewed baseline. `pnpm audit` reported no known vulnerabilities on 2026-12-15. TypeScript 7 is a new compiler line that Next 16.4 does not document support for.
- **Consequences.** Upgrades go through their own PR with the full suite.

## D03 · 2026-12-15 · OpenUI install script

- **Decision.** Leave the `@openuidev/lang-core` postinstall script unapproved.
- **Alternatives.** Approve it with `pnpm approve-builds`.
- **Rationale.** The script only sends install telemetry; the package works without it (all tests pass). Telemetry from a builder machine is not needed.
- **Consequences.** None for runtime. Listed in `pnpm.ignoredBuiltDependencies`.

## D04 · 2026-12-15 · PostgreSQL through PGlite

- **Decision.** Use PostgreSQL as specified, embedded in-process through `@electric-sql/pglite` 0.6.3. Migrations are plain SQL in `db/migrations`.
- **Alternatives.** A hosted PostgreSQL (paid or account-bound), Docker PostgreSQL (Docker is not installed on the build machine), SQLite.
- **Rationale.** PGlite is real PostgreSQL compiled to WASM, so SQL, constraints and transactions are genuine. A judge can run the full app with `pnpm install && pnpm dev`, no database server or account.
- **Consequences.** One Node process owns the database, so the app runs as a single instance. Data lives in memory unless `PGLITE_DATA_DIR` is set. Moving to a server PostgreSQL means replacing the connection module; the SQL stays the same.

## D05 · 2026-12-15 · Generation mode

- **Decision.** Default to `GENERATION_MODE=replay`.
- **Alternatives.** Require a live model key to run the app.
- **Rationale.** No Thesys/OpenUI key is configured on the build machine and the owner ruled out paid services. Replay builds a validated OpenUI program for the current case and renders it with the real OpenUI renderer and real actions, labelled "Replay layout · live data" (fallback F2 in the feasibility notes, which called it "Recorded layout").
- **Consequences.** S1 (live model access) stays open until someone runs live mode with a key. The UI never claims live generation in replay mode.

## D06 · 2026-12-15 · Session secrets

- **Decision.** Drop `SESSION_SECRET` and `INVITE_SIGNING_KEY` from the environment example.
- **Alternatives.** Signed invite and session tokens.
- **Rationale.** Invites and sessions are 256-bit random tokens; only their SHA-256 hashes are stored. Nothing is signed, so no signing key is needed.
- **Consequences.** Revocation is a database update. Tokens cannot be verified without the database, which is acceptable for a single instance.

## D07 · 2026-12-15 · Demo defaults

- **Decision.** With no environment set, the app runs in demo mode with sandbox reset enabled. Production mode forbids reset (validated at startup).
- **Alternatives.** Copy the pack example exactly (`DEMO_RESET_ENABLED=false`).
- **Rationale.** The submission is a demo of synthetic data; a judge should not need configuration to reset the sandbox.
- **Consequences.** `APP_MODE=production` hides the role picker, the lab page and reset.

## D08 · 2026-12-15 · Engineering instructions file

- **Decision.** Copy the pack's `CLAUDE.md` to the repository root.
- **Alternatives.** Keep it only inside `docs/build-pack`.
- **Rationale.** The owner's build instructions for this repository asked for the copy.
- **Consequences.** The same text exists twice; the root copy is the one tools read.

## D09 · 2026-12-15 · Out-of-scope reads are not found

- **Decision.** A resource in another building, or a job assigned to another crew, returns 404. A permitted resource with a disallowed action returns 403.
- **Alternatives.** Return 403 for every denial.
- **Rationale.** A 403 confirms that the resource exists. Tenants must not learn about each other's cases.
- **Consequences.** Clients cannot tell "absent" from "not yours", which is intended. Role actions live in one table in `src/server/auth.ts`.

## D10 · 2026-12-15 · Window storage

**Context.** Work windows must be compared by the planner and shown to residents in local time.
**Alternatives.** Store UTC timestamps; store local minutes with the case date and the building's IANA zone.
**Decision.** Store whole minutes from local midnight, end exclusive, on a single case date, with the zone read from the building. UTC instants are derived with `toUtcIso`, which refuses nonexistent or ambiguous local times.
**Consequences.** Interval arithmetic stays integer and exact. Cases that cross midnight are out of scope for the MVP and are refused by window validation.

## D11 · 2026-12-15 · Grant identity

**Context.** An entry grant must not silently stretch to a new time, crew or home.
**Alternatives.** Grant per option; grant per exact entry with a fingerprint.
**Decision.** A grant reference binds unit, service, crew and an exact 15-minute entry. Its SHA-256 fingerprint is stored; an option that reuses a reference for anything else is refused with 409 and nothing is stored. Options that share an entry share its grant.
**Consequences.** Withdrawing one visit leaves the others intact. A changed time always asks the household again.

## D12 · 2026-12-16 · Replay layouts and the renderer-free spec

**Context.** No Thesys or OpenUI key is available on the build machine, and the prompt, parser and validator run in Next route handlers, where React client modules cannot be imported.
**Alternatives.** Hard-code React screens; ship a snapshot JSON schema; define the vocabulary once with `@openuidev/lang-core` and attach renderers separately.
**Decision.** `src/ui/spec.ts` defines the five components and four actions with `@openuidev/lang-core` and no renderers; the server builds the system prompt and parser from it. `src/ui/library.tsx` (client) reuses the same schemas and actions with React renderers. `GENERATION_MODE=replay` (the default) serves hand-authored OpenUI Lang programs that pass the same validator as live output, and every panel is labelled "Replay layout · live data" so nobody mistakes it for live generation.
**Consequences.** One vocabulary for model, validator and browser. Live generation (scenario S1) remains unproven until a key is supplied; the README says so.

## D13 · 2026-12-16 · One write path and seat cookies

**Context.** Approvals, withdrawals and limits can race, and a judge runs manager, crew and home in one browser.
**Alternatives.** Per-route handlers with their own checks; a single command pipeline. One session cookie per browser; one cookie per seat.
**Decision.** Every write goes through `executeCommand`: lock the case row, authorize, dedupe on (member, Idempotency-Key) with a body hash, compare `expectedRevision`, apply, recompute the plan, then write the new revision, an audit event and the receipt in one transaction. The revision event is published only after commit. Sessions are HttpOnly cookies per seat (`tr_s_manager`, `tr_s_crew`, `tr_s_home`) chosen by the `x-tr-slot` header, so three roles can share a browser. Writes need a same-origin `Origin` and a double-submit CSRF token.
**Consequences.** A stale or racing command fails with 409 and the current revision instead of overwriting. An approval that stops fitting after a withdrawal is superseded with "cancelled" notices; a fresh approval sends "changed" notices to homes that already heard about the plan. SSE carries only revision numbers; each client refetches its own projection.

## D14 · 2026-12-16 · Security review fixes

**Context.** An independent review of the M06 API found that a crew could probe private limits through option feasibility, that the app defaulted to demo mode, and that several DoS and lifecycle gaps existed.
**Decision.**
- Only the manager sees why an option is rejected. Crew and residents see "Not usable yet" with no rejection counts, and a case holds at most 6 options, which bounds what probing can reveal.
- `APP_MODE` now defaults to `production`, and sandbox reset needs `DEMO_RESET_ENABLED=true`, so demo seats exist only when explicitly enabled.
- Request bodies are read as a stream with a 16 KiB byte cap.
- Seat, invite and reset routes are throttled per client address. View generation needs a same-origin CSRF token and is throttled per session.
- SSE streams close cleanly on abort, never enqueue after close, and are capped at 3 per session.
- Cookies are `Secure` whenever the origin is HTTPS or the mode is production. Reset runs as a single shared operation.

**Accepted risk.** Any committed change, including a private limit, advances the case revision that every member sees. This reveals that something changed, never what or whose.
- Follow-up from the PR review: residents receive no plan options and see windows only for an approved plan that includes their home. Anonymous throttling ignores forwarding headers unless `TRUST_PROXY=true`, and the throttle map has a hard size bound.

## D15 · 2026-12-16 · SVG building cutaway instead of WebGL

**Context.** The UI spec asks for a building view that shows which homes are affected, works by keyboard and screen reader, and stays readable at 320 px.
**Alternatives.** A WebGL or three.js tower; a CSS grid of divs; an SVG cutaway.
**Decision.** An SVG cutaway, 12 floors by 4 homes, where each home is a focusable `role="button"` with `aria-pressed` and a label that states its status in words. Every status also has a symbol, so no state depends on color. A "Floor list" table offers the same homes and selection without the SVG.
**Consequences.** No 3D dependency and no canvas accessibility gap. The view is static rather than rotatable, which suits a building of this size.

## D16 · 2026-12-16 · Library actions through custom_action steps

**Context.** The browser check found that choosing "Change" on the second or third entry visit did nothing. `@openuidev/react-lang` 1.3.0 drops a bare `{ type, params }` action whose type is a declared library action.
**Decision.** Renderers raise per-item actions as a step plan `{ steps: [{ type: "custom_action", name, params }] }`, which the runtime delivers to `onAction`. A component test picks the second visit and checks its id.
**Consequences.** Each visit row reaches the host with its own id; generated programs are unchanged.

## D17 · 2026-12-16 · Restoration model

**Context.** R09 and R10 require visit-by-visit work records, a recorded return of service between visits, verification by every affected home, and no "all clear" while any home is waiting.
**Decision.**
- Work state lives per visit of the active approval (`pending`, `started`, `restored`, `failed`). Visits start in order, and a visit starts only after every earlier one records a return. "No return" pauses the job; recording the return later resumes it. "Complete" is accepted only when every visit has a return, and it opens verification.
- Losing a needed entry permission during work pauses the job and blocks new starts, without superseding the approval or discarding completed visits. Regaining it resumes the job. While Paused, the manager may approve another feasible plan; that supersedes the paused approval, starts a fresh work log, and keeps the earlier visits linked to the plan they ran under (found in PR review).
- Only the manager sees household answers and follow-ups. The crew sees the job and its phase, matching the PRD boundary for technicians (found in PR review).
- Recovery votes, history and follow-ups are keyed by the approval, so a later plan never inherits earlier answers. A missing answer is "no reply", never restored. "Still out" opens one follow-up per home; "restored" resolves it. History is append-only.
- Only the manager closes, and only at all homes confirmed. A "still out" answer after closing reopens verification and keeps the earlier close in the audit.
- A crew offer, like a private limit, is retried once against the current revision after a 409, because it does not depend on other people's changes. Work actions are never retried automatically.
- The demo seat route allows 120 seat openings per minute in its single shared bucket (D14), so a room of people trying the demo is not throttled.

**Alternatives.**
- One "done" flag per job instead of per-visit records. Rejected: R09 needs to know which visit failed and to stop the next one starting before the first is back.
- Counting silence as restored after a timeout. Rejected: R10 forbids a false "all clear", so a missing answer stays "no reply".
- Letting the crew close the case. Rejected: the PRD gives closing and follow-up to the manager, and the crew never sees household answers.
- Superseding the approval when access is lost mid-job. Rejected for now: completed visits would lose their link to the approval they ran under. Pausing keeps that history.

**Rationale.** Per-visit records keyed by approval are the smallest model that proves R09 and R10 in tests, keeps the audit append-only, and keeps household answers private.

**Consequences.** Contact with a still-out home happens outside the app; the queue shows who needs a visit. A revised plan after a pause goes through the usual option, review and approval steps; the demo story does not script it, but `tests/recovery.test.ts` covers it.

## D18 · 2026-12-16 · Resilience: stale screens, focus after decisions, reset budget

**Context.** M09 checks R08, R11 and R12 under network loss, keyboard-only use and repeated resets.
**Decision.**
- A failed refresh marks the screen stale. The header then reads "Reconnecting · last synced HH:MM" instead of "Synced", polling continues while stale, and the browser's `online` event triggers an immediate refresh. The open SSE stream alone is not treated as proof that the data is current.
- After an approval or close, focus moves to the result notice. The sheet's trigger lives inside the OpenUI panel, which re-renders for the new revision, so returning focus to it can leave focus on `<body>`.
- The demo reset route allows 20 resets per minute in its single shared bucket (was 6), enough for a full e2e run and a live demo. Reset stays refused outside demo mode or without `DEMO_RESET_ENABLED=true`, from the route and from `scripts/demo-reset.ts` alike.

**Alternatives.** Showing an offline banner from `navigator.onLine` alone: rejected, because a server restart is just as stale and `onLine` stays true. Restoring focus inside `Sheet` to a fallback element: rejected, because only the screen knows where the result appears.
**Rationale.** A stale screen must never claim to be in sync (R11), and a keyboard user must not lose their place after the most important action (R12).
**Consequences.** Replayed SSE events carry only a revision, so reconnecting never replays an action; the client refetches its projection.

## D19 · 2026-12-17 · Live mode the model can actually shape

**Context.** Live mode sent the model opaque IDs only, so it could do little more than copy the replay layout, and the crew screen had no OpenUI at all.
**Decision.**
- The view request carries optional role-safe `facts` built from the member's own projection: option labels, visit counts, longest visit, homes and fit (the crew sees the masked reason it already sees), a resident's own visit windows and status, and the crew's own visits. A strict schema bounds every field.
- Three new library blocks: `Note` (one sentence, no digits, no links, tone info/warn/ok), `WhyBlocked` (only options that do not fit; the host supplies the reasons) and `WorkSteps` (the crew's visits; the host decides which single step each visit allows). A panel holds one to four blocks with exactly one primary.
- The crew gets a `work` panel once a plan is approved. `Work` actions carry a visit reference and a step, and go through the same `/work` command and domain rules as before.
- The system prompt drops the SDK's generic chat sections (`@ToAssistant`, `@OpenUrl`, buttons, charts) and lists only this library's actions.
- An in-process cache keyed by incident and the exact request shares one model call between tabs and reloads; a fallback expires after 30 s so a recovered provider is asked again. The model's reply may be wrapped in a code fence; the first fenced block is used.
- While a newer revision loads, the last panel stays visible, read-only and marked "Updating…". Every panel shows its OpenUI Lang source.

**Alternatives.** Sending the raw projection: rejected, it holds figures the model could copy and identifiers it does not need. Letting the model write free text with figures: rejected, figures must stay bound to host data. Keeping the crew's hand-written work log: rejected, it left one role outside OpenUI.
**Rationale.** The model needs to know what each reference means to arrange a useful panel, and digit-free notes plus host-bound figures keep it unable to leak a limit or unit code.
**Consequences.** Live mode remains unverified against the real endpoint until the owner supplies a key. The cache is per process, like the rest of the app.
- Follow-up from the code review:
  - `WorkSteps` and `SlotPicker` must list every reference in host order without repeats, and `WorkSteps` must carry its `Work` action when work is offered. `WorkSteps` also orders visits from host data, so a reordered list cannot move the next step.
  - Panel titles follow the note rules: no digits, 80 characters at most.
  - No option may be listed twice.
  - The cache moves a regenerated entry to the newest position.
  - A 409 from the view endpoint makes the screen fetch the current case instead of waiting for the stream.
  - The crew and home screens offer Retry when the panel fails to load.
  - While updating, the panel ignores actions but stays focusable (no `inert`), so keyboard users keep their place.
