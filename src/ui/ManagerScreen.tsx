"use client";

import { useEffect, useRef, useState } from "react";
import { apiWrite, errorMessage, ApiError, type Seat } from "@/client/api";
import { hostData } from "@/client/host";
import { useCase } from "@/client/useCase";
import { useDecisionView } from "@/client/useDecisionView";
import type { CaseProjection, ChoiceView } from "@/server/projection";
import { AppHeader, SignedOut } from "./AppHeader";
import { DecisionPanel, type DecisionAction } from "./DecisionPanel";
import { FollowUp } from "./FollowUp";
import { Impact } from "./Impact";
import { Sheet } from "./Sheet";

const SEAT: Seat = "manager";

type Props = { incidentId: string };

type Notice = { tone: "ok" | "error" | "info"; text: string } | null;

function ApprovalCard({ projection }: { projection: CaseProjection }) {
  const approval = projection.approval;
  if (!approval) return null;
  const choice = projection.plan.choices.find((candidate) => candidate.optionId === approval.optionId);
  return (
    <section className="card approval-card" aria-labelledby="approval-title">
      <h2 id="approval-title" className="section-title">
        <span className="chip chip-ok">✓ Approved</span> {choice?.label ?? approval.optionId}
      </h2>
      <p className="tabular">
        {choice?.windows} · {approval.affectedCount} homes notified · revision {approval.revision} ·{" "}
        {new Date(approval.approvedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </p>
    </section>
  );
}

function WorkSummary({ projection }: { projection: CaseProjection }) {
  const windows = projection.work?.windows ?? [];
  const done = windows.filter((window) => window.state === "restored").length;
  const paused = projection.incident.phase === "Paused";
  return (
    <section className="card" aria-labelledby="progress-title">
      <h2 id="progress-title" className="section-title">
        Work progress
      </h2>
      <p className="tabular">
        {done} of {windows.length} visits with service returned
      </p>
      {paused ? (
        <p className="notice notice-error" role="status">
          Work is paused: service did not return after a visit, or an entry permission changed. The crew cannot start the next visit until this is resolved.
        </p>
      ) : null}
    </section>
  );
}

/** The manager's console: building impact on the left, the generated decision panel on the right. */
export function ManagerScreen({ incidentId }: Props) {
  const { projection, state, lastSync, live, refresh } = useCase(SEAT, incidentId);
  const [attempt, setAttempt] = useState(0);
  const view = useDecisionView(SEAT, incidentId, projection?.incident.revision ?? null, { attempt, onConflict: refresh });
  const [reviewing, setReviewing] = useState<ChoiceView | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // After a decision the control that opened the sheet is often gone, so focus moves to the result.
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const focusNotice = () => requestAnimationFrame(() => noticeRef.current?.focus());
  const [announcement, setAnnouncement] = useState("");
  const lastRecommended = useRef<string | null | undefined>(undefined);

  const recommended = projection?.plan.recommended ?? null;
  useEffect(() => {
    if (!projection) return;
    if (lastRecommended.current !== undefined && lastRecommended.current !== recommended) {
      const label = projection.plan.choices.find((choice) => choice.optionId === recommended)?.label;
      setAnnouncement(label ? `Plan changed. Review ${label.toLowerCase()}.` : "Plan changed. No authorized plan fits.");
    }
    lastRecommended.current = recommended;
  }, [projection, recommended]);

  if (state.kind === "signed-out") return <SignedOut message={state.message} />;
  if (!projection) {
    return (
      <main id="main" className="page">
        <p role="status" className="muted">
          {state.kind === "error" ? state.message : "Loading Harbor House…"}
        </p>
      </main>
    );
  }

  const handleAction = (action: DecisionAction) => {
    if (action.name === "Review") {
      const choice = projection.plan.choices.find((candidate) => candidate.optionId === action.id && candidate.feasible);
      if (choice) setReviewing(choice);
    }
    if (action.name === "RequestOptions") {
      setNotice({ tone: "info", text: "The crew console shows this blocked case and can offer a new authorized option." });
    }
  };

  const confirm = async () => {
    if (!reviewing) return;
    setBusy(true);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/approve`, "POST", {
        expectedRevision: projection.incident.revision,
        optionId: reviewing.optionId,
        mapVersion: projection.incident.mapVersion,
      });
      setNotice({ tone: "ok", text: `Approved ${reviewing.label.toLowerCase()}. Affected homes were notified.` });
      setReviewing(null);
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setNotice({ tone: "error", text: stale ? "The case changed while you were reviewing. The latest plan is shown; review it again." : errorMessage(error) });
      setReviewing(null);
    } finally {
      setBusy(false);
      await refresh();
      focusNotice();
    }
  };

  const closeCase = async () => {
    setBusy(true);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/close`, "POST", { expectedRevision: projection.incident.revision });
      setNotice({ tone: "ok", text: "Case closed. Every affected home confirmed service is back." });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
      await refresh();
      focusNotice();
    }
  };

  const focus = projection.building?.focusOptionId;
  const focusLabel = projection.plan.choices.find((choice) => choice.optionId === focus)?.label ?? null;

  return (
    <>
      <AppHeader building={projection.incident.buildingName} service={projection.incident.service} phase={projection.incident.phase} seat="Building manager" lastSync={lastSync} live={live} />
      <main id="main" className="page console">
        <h1 className="sr-only">{projection.incident.title}</h1>
        <div className="console-grid">
          {projection.building ? <Impact units={projection.building.units} floors={projection.building.floors} focusLabel={focusLabel} /> : null}
          <div className="console-side">
            <p className="sr-only" aria-live="polite">
              {announcement}
            </p>
            {notice ? (
              <p ref={noticeRef} tabIndex={-1} className={`notice notice-${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>
                {notice.text}
              </p>
            ) : null}
            {view.kind === "none" && !["Draft", "Review", "Blocked", "Paused"].includes(projection.incident.phase) ? null : (
            <section className="card decision-card" aria-labelledby="compare-title">
              <h2 id="compare-title" className="sr-only">
                Decision
              </h2>
              {view.kind === "ready" ? (
                <DecisionPanel view={view.view} host={hostData(projection)} onAction={handleAction} updating={view.stale} />
              ) : view.kind === "none" ? (
                <p className="muted">Waiting for the crew to offer options.</p>
              ) : view.kind === "error" ? (
                <p role="alert">
                  {view.message}{" "}
                  <button type="button" className="pill pill-quiet" onClick={() => setAttempt((value) => value + 1)}>
                    Retry
                  </button>
                </p>
              ) : (
                <DecisionPanel view={null} host={hostData(projection)} onAction={handleAction} />
              )}
              {view.kind === "ready" && view.fallback ? <p className="muted small">The live layout was unavailable, so the replay layout is shown.</p> : null}
            </section>
            )}
            {projection.recovery ? (
              <FollowUp recovery={projection.recovery} closed={projection.incident.phase === "Closed"} busy={busy} onClose={closeCase} />
            ) : null}
            <ApprovalCard projection={projection} />
            {projection.work && !projection.recovery ? <WorkSummary projection={projection} /> : null}
          </div>
        </div>
      </main>
      <Sheet title={reviewing ? `Approve ${reviewing.label.toLowerCase()}?` : "Approve"} open={reviewing !== null} onClose={() => setReviewing(null)}>
        {reviewing ? (
          <>
            <dl className="facts tabular">
              <dt>Windows</dt>
              <dd>{reviewing.windows}</dd>
              <dt>Homes affected</dt>
              <dd>{reviewing.homes}</dd>
              <dt>Longest outage</dt>
              <dd>{reviewing.longest} min</dd>
              <dt>Revision</dt>
              <dd>{projection.incident.revision}</dd>
            </dl>
            <p className="muted small">Every affected home gets a notice. A later change sends a correction, never a silent edit.</p>
            <div className="sheet-actions">
              <button type="button" className="pill" onClick={confirm} disabled={busy}>
                {busy ? "Approving…" : "Confirm this revision"}
              </button>
              <button type="button" className="pill pill-quiet" onClick={() => setReviewing(null)} disabled={busy}>
                Cancel
              </button>
            </div>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
