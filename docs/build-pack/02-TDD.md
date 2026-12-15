# TowerRelay · Technical design document

## Architecture and boundaries

Proposed implementation uses a single TypeScript service with Next.js App Router, React, OpenUI, PostgreSQL, a worker for the transactional outbox, and an optional Three.js cutaway. Keep scheduling as a pure library. For this scale enumerate authorized choices. A solver adds value later when several jobs compete for the same resources.

~~~mermaid
flowchart LR
 R[Private resident view] --> API[Session and policy boundary]
 M[Manager workspace] --> API
 T[Crew checklist] --> API
 API --> DB[(PostgreSQL)]
 API --> P[Plan evaluator]
 P --> V[Role specific projection]
 V --> G[OpenUI generator and validator]
 G --> UI[React decision panels]
 UI -->|Confirmed command| API
 DB --> O[Outbox worker]
 O -->|Revision notice| API
~~~

### Source layout

- src/app contains manager, household and crew routes, plus api/v1 handlers.
- src/domain contains intervals, rank, transitions, grants and verification. Keep pure functions independent of framework and provider.
- src/server contains sessions, authorization, projections, transactions, generator and outbox.
- src/ui contains typed OpenUI components, floor list, cutaway and recovery views.
- db/migrations holds reversible changes. tests contains contract, policy, integration and browser suites. scripts holds deterministic demo seed and an isolated reset command.

## Storage contract

Use opaque UUID keys in deployment and short IDs in fixtures. Scope all records by organization and building. Use composite foreign keys and membership checks. Store instants in UTC, display in the named IANA zone. Reject ambiguous or nonexistent local times unless an offset disambiguates them.

| Relation | Essential columns and guarantees |
|---|---|
| building, unit, service_edge | zone, floor, display_code, service, group, map_version, verified_by. Unique building plus unit code. Freeze the map at approval. |
| membership, session | subject, role, building, unit or crew assignment, expiry, revocation. Store token hashes only. |
| incident, report | service, map_version, phase, revision, approved_option, incident_id, author_unit, reported_at. Reports can be detached with audit. |
| option, window | Immutable option revision, technician, scope, ordered UTC start/end, service_restored_after, crew and required access. Unique option and ordinal. |
| limit_record | incident, unit, minutes, changed_at. One active row per unit. Restrict reads to owner and evaluator. |
| access_grant | unit, incident, service, crew, exact interval, scope hash, status, expires_at. Require a fresh grant when any bound field changes. |
| work_log, recovery | work window and crew outcome. One current recovery row per approved plan and affected unit plus append-only change history. |
| decision, outbox, dedupe | actor, revision, command, redacted outcome, event id and delivery state. Unique actor plus incident plus idempotency key. No raw prompts. |

## State and concurrency

~~~mermaid
stateDiagram-v2
 [*] --> Draft
 Draft --> Review: verified alternatives
 Review --> Blocked: no feasible choice
 Blocked --> Review: new valid input
 Review --> Approved: manager confirms
 Approved --> Review: inputs change before start
 Approved --> Working: crew starts
 Working --> Paused: grant lost or intermediate failure
 Paused --> Review: operator supplies revised remaining scope
 Working --> Verifying: last window complete
 Verifying --> Closed: all confirmed and manager closes
 Closed --> Verifying: corrected household response
~~~

Each modifying command authenticates, checks active membership and action scope, then locks the incident row. Look up the idempotency key before comparing revision. An exact retry returns its original receipt after reauthorization. Reuse with a different body returns 409. Compare expected revision, validate and recompute from current records, write state, revision, audit and outbox in one transaction. On rollback deliver nothing. Preserve completed windows when replanning. A withdrawal during work alerts the assigned operator immediately and blocks new starts. Never issue equipment commands.

## Planning contract

1. Validate map version, authorized work package, nonempty affected set, positive whole-minute ordered windows and available crew. Verify each required entry interval independently. A missing grant yields awaiting_access, which cannot be approved.
2. For each affected household sort intervals. Union overlaps and adjacent windows. For duration limits treat an unverified service gap as continuous interruption including the gap. Require technician certification of restoration for the proposed split. During execution require a recorded return before the second window can start.
3. For each household h compute total interrupted minutes T(h) and maximum uninterrupted minutes C(h). Reject if C(h) exceeds an active limit. Equality passes. Absence of a cap conveys no entry permission.
4. Rank feasible choices by the tuple (sum of T, maximum C, number of visits, earliest start, stable option ID). Report aggregate rejection codes to the manager. Exclude rejected choices from approval even if displayed. Empty results require operator review.
5. On approval snapshot the option and affected set. Issue notices to affected homes, including changes or cancellations for anyone previously notified. Keep the old plan visible as superseded. Do not carry forward recovery votes from an earlier plan.

## API v1

Session cookie with HttpOnly, Secure and SameSite settings. Validate origin and CSRF on writes. Paths below follow /api/v1. Mutation body carries expectedRevision plus the fields shown. Supply Idempotency-Key on every mutation. Use the authenticated membership to derive household and role. Return a receipt containing incidentId, revision, eventId and phase. Reject unknown fields.

| Method and path | Actor and payload | Successful outcome |
|---|---|---|
| POST /reports | Resident, service and category, no revision for new record | 201 private report |
| POST /incidents | Manager, service, mapVersion, reportIds, no revision for creation | 201 draft |
| POST /incidents/{id}/reports | Manager, reportId | 200 link after same-property check |
| POST /incidents/{id}/options | Assigned crew, verified option and mapVersion | 201 immutable option |
| GET /incidents/{id} | Scoped member | 200 authorized projection and revision |
| PUT /incidents/{id}/limit | Resident, minutes integer 1–1440 or null | 200 recompute or clear |
| PUT /incidents/{id}/access | Resident, grantRef, status granted or withdrawn | 200 update exact grant |
| POST /incidents/{id}/view | Scoped member, panel and revision, read only | 200 validated OpenUI program stream or labeled fallback |
| POST /incidents/{id}/approve | Manager, optionId and mapVersion | 200 approved snapshot |
| POST /incidents/{id}/work | Assigned crew, windowId and action start, restored, complete or pause | 200 work state |
| PUT /incidents/{id}/recovery | Affected resident, status restored or still_out | 200 current vote and follow-up |
| POST /incidents/{id}/close | Manager, expectedRevision only | 200 if all confirmed |
| GET /incidents/{id}/events | Scoped member, Last-Event-ID optional | SSE invalidation with revision only |

Errors return code, requestId, retryable and an authorized currentRevision where appropriate. 400 malformed input, 401 expired session, 403 denied action, 404 absent or out of scope, 409 stale revision or invalid transition, 422 infeasible choice, 429 throttled, 503 temporary outage. Return no raw database or provider errors.

~~~mermaid
sequenceDiagram
 participant H as Home 5B
 participant A as Service
 participant P as Planner
 participant M as Manager
 H->>A: Confirm limit 60 at revision 8
 A->>P: Evaluate authorized options
 P-->>A: Only SPLIT fits
 A-->>H: Commit revision 9
 A-->>M: Revision 9 invalidation
 M->>A: Fetch comparison for 9
 A-->>M: Validated OpenUI view
 M->>A: Approve revision 8
 A-->>M: 409 and refresh
~~~

## Generation and failure isolation

One model task only. A resident edits a structured control directly. After the server evaluates the case, authorize and redact the projection, generate an OpenUI Lang program from the supplied library grammar, and validate the parsed result. Use the system prompt in 08-reference/generation.md and schemas for its input and transport envelope. No mutation tools, browsing, arbitrary HTML or links. The host binds IDs to its own values and provides the confirmation shell. Never rely on generated numbers. Discard a late stream if its revision changed.

SSE carries a scoped opaque revision notification. Fetch a fresh role projection on reconnect or a skipped sequence. Deduplicate by eventId. Poll every five seconds on transport failure and label stale data. A server-side heartbeat should refresh membership and close revoked sessions. Disable stale controls and preserve drafts for manual reconfirmation.

## Operations and privacy

Use separate synthetic and real tenants with independent secrets. Never expose a role-switcher outside demo mode. Redeem short-lived one-use resident invites into revocable sessions. Never log invite URLs, exact caps, resident names, apartment numbers or raw model inputs. Prevent cross-site requests, stale callbacks and replay. Apply per-session generation quotas and body size limits. Rate-limit failures must leave the direct private form usable. A manager may infer a constraint in a tiny group. Suppress counts for small public groups, never expose explanations to neighbors, and review the pilot policy.

Deploy an HTTPS Node service and outbox worker near PostgreSQL. Require private environment settings, no-store for role projections, migrations before rollout, backup and restore exercise, health and readiness checks, and a signed-off demo seed. Track command latency, outbox age, stale conflicts and generation fallback rate. On error disable live generation, drain the worker, roll back to the previous compatible image and replay undelivered notifications from committed events. Expire demo data after 24 hours. Decide real retention, residency, access and deletion rules with each operator before onboarding.
