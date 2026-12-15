# UI and interaction specification

## Visual direction

Use the [OpenUI light site](https://www.openui.com/) as reference. Chrome inspection on December 15 showed a neutral oklch(0.97 0 89.876) body, ink oklch(0.097 0 0), Inter 400, Inter Display 600 headings with −1 px tracking and flat #0a0a0a primary pills with white 500 text, 9999 px radius and 0 9px 0 20px padding. The promotional orange strip belongs to the event. Reserve product colors for service state. The following are proposed adaptations.

~~~css
:root {
  --paper: #f5f5f5; --ink: #0a0a0a; --surface: #fff; --muted: #52525b;
  --line: #d4d4d8; --focus: #174bd4; --active: #115e59;
  --waiting: #854d0e; --out: #b42318; --radius: 16px;
}
@theme inline {
  --color-paper: var(--paper); --color-ink: var(--ink);
  --color-focus: var(--focus); --color-recovery: var(--active);
  --font-sans: Inter, system-ui, sans-serif;
  --font-display: "Inter Display", Inter, system-ui, sans-serif;
}
~~~

Use 8 px spacing increments, 32/38 title, 22/28 section heading, 16/24 body and 14/20 labels. Tabular numerals for times and counts. Give action buttons at least 44 px height. Use round pills for actions and quieter rectangular status chips with symbols and text. Keep a persistent demo badge and last-sync label.

## Manager layout

~~~text
Harbor House       Water · Planned service        Demo   Synced
--------------------------------------------------------------
12 floors · 48 homes           | Compare authorized plans
[Cutaway] [Floor list]         | ONE      75 min       Blocked
12   A   B?  C   D             | SPLIT    45 + 45 min  Fits
11   A   B+  C   D             | 12 homes · 1,080 home-minutes
10   A   B+  C   D             | 180 more than the single visit
09   A   B!  C   D             | [Review revised plan]
...                            | Changes since last approval
--------------------------------------------------------------
+ restored     ! still out     ? awaiting reply
~~~

Use the left panel for the current phase. Response symbols replace planned highlights only during verification. The right panel becomes the follow-up queue at that point. Desktop uses a 56/44 split, tablet stacks the panels, and mobile places the current action first with details in a bottom sheet. Keep the household screen single column without a neighbor map.

| Screen | Primary action | Empty or loading | Failure and recovery | Confirmed state |
|---|---|---|---|---|
| Invite | Open my home | Verify link | Expired → request new link | Show only own unit |
| Report | Send issue | Category choices | Preserve draft on retry | Private receipt |
| Intake | Verify affected homes | Import or select approved map | Missing mapping → request review | 12 affected of 48 |
| Private limit | Confirm 60 minutes | Unset is explicit | Invalid range → inline message | Saved privately |
| Comparison | Review revised plan | Skeleton and current revision | No plan fits → ask crew for options | Highlight feasible choices |
| Access | Allow or withdraw this visit | Pending response | Slot changed → refresh | Show date and time receipt |
| Approval | Confirm this revision | Snapshot loading | Stale → compare changes | Timestamp and affected count |
| Crew | Record service return | Await approval | Interrupted → contact manager | Advance to next window |
| Household check | Back on / Still out | Await final visit | Offline → pending retry | Saved with correction button |
| Follow-up | Contact or close | No replies yet | Still out → follow-up task | 12 of 12 verified |
| Demo control | Reset this sandbox | Show seed name | Wrong environment → hide | Fresh isolated case |

Keep the model-generated panel inside a fixed shell. Announce “Plan changed. Review two shorter visits.” in a polite live region. Avoid announcing names or cap values. Never auto-submit on selection. Preserve keyboard focus after incremental edits. Support Escape to dismiss a sheet and restore focus to its trigger. Provide list equivalents to rotation and hover. Use subtle 160 ms transitions, no auto-rotation and instant updates for reduced motion. Keep time zone explicit. Translation strings include plural forms.
