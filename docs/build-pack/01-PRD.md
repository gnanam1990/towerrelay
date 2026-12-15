# TowerRelay · Product requirements
**Version 1.0 · Proposed scope · Product owner sign-off pending**

## 1. Product decision

A manager needs to schedule a planned interruption across occupied apartments. The people who understand the equipment, the homes affected and the person allowed to approve a change each hold different information. The product turns those inputs into a reviewable plan and tracks recovery home by home.

**Primary outcome** Reduce disruption while respecting every known hard limit and keeping unresolved homes visible. The first customer is a manager responsible for repeated maintenance in an occupied multi-unit property. Residents use a private mobile link. A technician uses an assigned work card. The central promise is that someone can change the plan without publicly explaining their personal circumstances.

## 2. One end-to-end case

Harbor House is a fictional 12-floor property with A–D homes on each floor. A technician supplies authorized alternatives for planned water work. The topology identifies line B. The default whole-property option affects 48 homes. A better option covers only 12. The manager sees a transparent comparison.

| Option | Homes | Windows in property time | Longest outage | Household-minutes |
|---|---:|---|---:|---:|
| ALL | 48 | 09:00–10:30 | 90 | 4,320 |
| ONE | 12 | 10:00–11:15 | 75 | 900 |
| SPLIT | 12 | 10:00–10:45 and 14:00–14:45 | 45 | 1,080 |

A resident in 5B sets a 60-minute maximum. Only SPLIT fits. The manager sees the reason category privately without the resident's identity or exact limit. Service must truly return between visits. Splitting a single outage on paper cannot bypass a limit. SPLIT costs 180 household-minutes more than ONE. At 40 minutes the manager must obtain a new authorized alternative.

7B withdraws access at 14:00. The crew supplies a revised split option LATE whose second visit starts at 16:00. 7B agrees to the new time. Keep the unchanged 10:00 permission. The manager checks the new plan and approves. After the second visit 10 homes confirm, 9B reports no water and 12B has not replied. The case stays open until both confirm. No one should see an “all clear” message while a home is still waiting.

## 3. People and decisions

| Person | Primary job | Information boundary |
|---|---|---|
| Property manager | Review impact, request authorized options, approve, contact outstanding units and close | Sees required access status and unit-level follow-up when assigned. No personal explanations. |
| Resident | Report an issue, set limits, give or withdraw access, verify return | Own household and published windows only. No other unit responses. |
| Technician | Supply verified scope, times and alternatives, record work | Assigned job, necessary access status and times only. |
| Concierge, later | Assist residents without smartphones | Requires explicit delegation and a recorded read-back. |
| Portfolio team, later | Compare repeated interruptions across sites | Aggregate statistics with small-group suppression. |

## 4. Requirements and acceptance

| ID | Priority and owner | Acceptance criteria | Module |
|---|---|---|---|
| R01 | P0 manager | Seed 48 unique units and verify line B has 12. Reject a job with ambiguous dependencies or an unknown unit. | M01–02 |
| R02 | P0 resident | Submit an issue with service and own unit. Suggest matching active cases in the same building and service. Only a manager can link a report. Keep the original author and timestamp private. | M02 |
| R03 | P0 resident | Preview, confirm, change and clear a private maximum in whole minutes. No free-text reason is required. Changing it after approval flags the plan for review. | M03 |
| R04 | P0 planner | Respect approved topology, crew availability, explicit access and all hard limits. Explain excluded choices. Rank feasible alternatives by impact. Supply a no-option path. | M04 |
| R05 | P0 manager | Get a generated OpenUI comparison from the current case. Change one constraint and preserve unaffected selections. Generated output alone cannot approve work. | M05 |
| R06 | P0 resident | Withdraw one permission and see the exact appointment affected. A newly offered window needs fresh consent. Unchanged grants survive. | M03, M06 |
| R07 | P0 manager | Approve only the current feasible revision. All affected residents see changed timing. A stale approval returns a conflict and a fresh comparison. | M06 |
| R08 | P0 all | Desktop cutaway and keyboard-accessible list report the same counts. An unaffected resident sees no private case details. | M07 |
| R09 | P0 technician | Record completion separately for each window. A failed intermediate return pauses remaining work for operator review. Only final completion opens household verification. | M08 |
| R10 | P0 resident | “Still out” creates a distinct follow-up. No response stays unknown. Permit corrections and block closure until all affected households explicitly confirm recovery. | M08 |
| R11 | P0 operator | Reconnect without duplicate actions. A second building cannot view the first one's case, including events. Retain a redacted decision history. | M01, M06, M09 |
| R12 | P0 presenter | Reset an isolated demo, replay the complete case, show generation status and provide a verified one-minute capture. | M09–10 |

## 5. Scope boundaries and adoption

**Initial release.** One water job, one verified topology, three roles, two live browser sessions plus a crew view, explicit response handling, English and a keyboard path. Platform bootstrap is M00. A simulated time control is available exclusively in demo mode.

**Later releases.** Multiple lifts and accessible routes, internet maintenance, overlapping move-ins, supplier quotes, expenses, multilingual notices, assisted response, damage documentation and portfolio reporting. Each service requires an operator-validated model. Start with a read-only import before adding writes to external systems.

**Excluded.** Emergency triage, automated equipment control, automatic apartment entry, repair diagnosis, determinations of liability, insurance payouts and payment execution. If someone reports an emergency, surface the property's approved emergency contact route outside scheduling.

**Business hypothesis.** Sell to property managers per occupied unit per month with a portfolio tier and optional onboarding for verified building maps. Resident access stays free. Interview managers about repeat visits and coordination time before setting price. Validate a pilot against comparable historical jobs with the same service type. Stop expansion if operators cannot maintain reliable maps.

## 6. Measurement and release gates

| Measure | Definition | Target or check |
|---|---|---|
| Continuous-limit violations | Approved plans exceeding any active cap | Zero in fixtures and pilot |
| False closures | Closed with unknown or still-out homes | Zero |
| Verified return | Confirmed homes divided by affected homes at observation time | 10/12 initially, then 12/12 |
| Delivery delay | Commit to fresh authorized UI on active second device | Proposed p95 under 2 seconds over 50 changes on test network |
| Interruption burden | Sum actual interrupted minutes across unique households | Compare planned and observed separately. No assumed savings. |
| Coordination effort | Manager minutes per completed job and repeat visits | Establish baseline, then compare median across the first ten similar jobs |
| Accessibility | Keyboard-only completion without WebGL or color cues | All core actions reachable |

If a resident never responds, the manager can mark contact attempts and escalate. A separate unresolved queue must remain visible. A real-world administrative closure policy is a pilot decision. See the risk register and ordered cut list for trade-offs.
