"use client";

import { useState } from "react";
import { ApiError, apiWrite, errorMessage, type Seat } from "@/client/api";
import { hostData, visitOrdinal } from "@/client/host";
import { useCase } from "@/client/useCase";
import { useDecisionView, type ViewState } from "@/client/useDecisionView";
import { FIXTURE_OPTIONS, fixtureOptionInput } from "@/domain/fixtures";
import type { WorkAction } from "@/domain/recovery";
import { formatWindow } from "@/domain/time";
import type { CaseProjection } from "@/server/projection";
import { AppHeader, SignedOut } from "./AppHeader";
import { DecisionPanel, type DecisionAction } from "./DecisionPanel";
import { Impact } from "./Impact";

const SEAT: Seat = "crew";

function PlanStatus({ projection }: { projection: CaseProjection }) {
  const approved = projection.approval ? projection.plan.choices.find((choice) => choice.optionId === projection.approval?.optionId) : undefined;
  if (approved) {
    return (
      <p className="tabular">
        <span className="chip chip-ok">✓ Approved</span> {approved.label} · {approved.windows} · {approved.homes} homes
      </p>
    );
  }
  if (projection.incident.phase === "Blocked") {
    return (
      <p>
        <span className="chip chip-blocked">✕ Blocked</span> No offered option is usable yet. Offer another option below.
      </p>
    );
  }
  return <p className="muted">Waiting for the manager to approve a plan. Do not start work.</p>;
}

/** The generated crew panel: the work steps once a plan is approved, otherwise the plans that fit. */
type CrewDecisionProps = { view: ViewState; projection: CaseProjection; busy: boolean; onAction: (action: DecisionAction) => void; onRetry: () => void };

function CrewDecision({ view, projection, busy, onAction, onRetry }: CrewDecisionProps) {
  if (view.kind === "none") return null;
  if (view.kind === "error") {
    return (
      <p role="alert">
        {view.message}{" "}
        <button type="button" className="pill pill-quiet" onClick={onRetry}>
          Retry
        </button>
      </p>
    );
  }
  if (view.kind === "loading") return <DecisionPanel view={null} host={hostData(projection)} onAction={onAction} />;
  return (
    <>
      <DecisionPanel view={view.view} host={hostData(projection)} onAction={onAction} updating={view.stale || busy} />
      {view.fallback ? <p className="muted small">The live layout was unavailable, so the replay layout is shown.</p> : null}
    </>
  );
}

/** The crew console: the plan in force, entry answers by home, and options the technician can offer. */
export function CrewScreen({ incidentId }: { incidentId: string }) {
  const { projection, state, lastSync, live, refresh } = useCase(SEAT, incidentId);
  const [attempt, setAttempt] = useState(0);
  const view = useDecisionView(SEAT, incidentId, projection?.incident.revision ?? null, { attempt, onConflict: refresh });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  if (state.kind === "signed-out") return <SignedOut message={state.message} />;
  if (!projection?.building) {
    return (
      <main id="main" className="page">
        <p role="status" className="muted">
          {state.kind === "error" ? state.message : "Loading the crew console…"}
        </p>
      </main>
    );
  }

  const registered = new Set(projection.plan.choices.map((choice) => choice.optionId));
  const offerable = FIXTURE_OPTIONS.filter((option) => !registered.has(option.id));
  const entries = projection.building.units.filter((unit) => unit.affected && unit.access !== null);

  const offer = async (id: string) => {
    const option = FIXTURE_OPTIONS.find((candidate) => candidate.id === id);
    if (!option) return;
    setBusy(id);
    try {
      // An offer is independent of other people's changes, so a stale revision is retried once.
      const send = (revision: number) => apiWrite(SEAT, `/api/v1/incidents/${incidentId}/options`, "POST", { expectedRevision: revision, option: fixtureOptionInput(option) });
      try {
        await send(projection.incident.revision);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409 && error.body.currentRevision !== undefined)) throw error;
        await send(error.body.currentRevision);
      }
      setMessage({ tone: "ok", text: `Option ${id} offered. Homes that need a visit are asked separately.` });
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setMessage({ tone: "error", text: stale ? "The case changed. The latest state is shown; offer again if still needed." : errorMessage(error) });
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const work = async (ordinal: number, action: WorkAction) => {
    setBusy(`work-${ordinal}-${action}`);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/work`, "POST", { expectedRevision: projection.incident.revision, ordinal, action });
      const text: Record<WorkAction, string> = {
        start: `Visit ${ordinal + 1} started.`,
        restored: `Service return recorded for visit ${ordinal + 1}.`,
        pause: `Visit ${ordinal + 1} paused. The manager can see the job is on hold.`,
        complete: "Job complete. Affected homes are now asked to confirm their service.",
      };
      setMessage({ tone: "ok", text: text[action] });
    } catch (error) {
      setMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  /** A work step from the generated panel goes through the same /work command as before. */
  const handleAction = (action: DecisionAction) => {
    if (action.name !== "Work" || !action.work) return;
    const ordinal = visitOrdinal(action.id);
    if (ordinal === null || !projection.work?.windows.some((window) => window.ordinal === ordinal)) return;
    void work(ordinal, action.work);
  };

  const finished = ["Verifying", "Closed"].includes(projection.incident.phase);

  return (
    <>
      <AppHeader building={projection.incident.buildingName} service={projection.incident.service} phase={projection.incident.phase} seat="Crew" lastSync={lastSync} live={live} />
      <main id="main" className="page console">
        <h1 className="sr-only">Crew console · {projection.incident.title}</h1>
        <div className="console-grid">
          <Impact units={projection.building.units} floors={projection.building.floors} focusLabel={projection.plan.choices.find((choice) => choice.optionId === projection.building?.focusOptionId)?.label ?? null} />
          <div className="console-side">
            {message ? (
              <p className={`notice notice-${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>
                {message.text}
              </p>
            ) : null}
            <section className="card decision-card" aria-labelledby="plan-title">
              <h2 id="plan-title" className="section-title">
                Plan in force
              </h2>
              {/* The approved plan stays visible after completion so the crew can still look up the visit times. */}
              <PlanStatus projection={projection} />
              {finished ? null : (
                <>
                  {projection.incident.phase === "Paused" ? (
                    <p className="notice notice-error" role="status">
                      Work is paused. Do not start the next visit until service returns and every needed entry is allowed.
                    </p>
                  ) : null}
                  <CrewDecision view={view} projection={projection} busy={busy !== null} onAction={handleAction} onRetry={() => setAttempt((value) => value + 1)} />
                </>
              )}
            </section>
            {finished ? (
              <section className="card" aria-labelledby="verify-title">
                <h2 id="verify-title" className="section-title">
                  Job complete
                </h2>
                <p>
                  {projection.incident.phase === "Closed"
                    ? "The manager closed the case after every home confirmed."
                    : "Homes are confirming their service. The manager follows up and will assign any return visit."}
                </p>
              </section>
            ) : null}
            <section className="card" aria-labelledby="entries-title">
              <h2 id="entries-title" className="section-title">
                Entry answers
              </h2>
              {entries.length === 0 ? (
                <p className="muted">No home entries are needed for the focused plan.</p>
              ) : (
                <ul className="plain-list">
                  {entries.map((unit) => (
                    <li key={unit.code}>
                      <strong>{unit.code}</strong> · {unit.access === "granted" ? "allowed" : unit.access === "withdrawn" ? "withdrawn" : "awaiting reply"}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card" aria-labelledby="offer-title">
              <h2 id="offer-title" className="section-title">
                Offer an option
              </h2>
              <p className="muted small">Options are immutable and attributed to you. The planner checks them against private limits you never see.</p>
              {offerable.length === 0 ? (
                <p className="muted">Every prepared option has been offered.</p>
              ) : (
                <ul className="plain-list">
                  {offerable.map((option) => (
                    <li key={option.id} className="offer-row">
                      <span className="tabular">
                        <strong>{option.id}</strong> · {option.windows.map(([start, end]) => formatWindow([Number(start), Number(end)])).join(", ")}
                        {option.requiredGrants.length > 0 ? ` · needs ${option.requiredGrants.length} entry ${option.requiredGrants.length === 1 ? "visit" : "visits"}` : ""}
                      </span>
                      <button type="button" className="pill" onClick={() => offer(option.id)} disabled={busy !== null}>
                        {busy === option.id ? "Offering…" : `Offer ${option.id}`}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
