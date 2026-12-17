"use client";

import { useState } from "react";
import { ApiError, apiWrite, errorMessage, type Seat } from "@/client/api";
import { hostData } from "@/client/host";
import { useCase } from "@/client/useCase";
import { useDecisionView } from "@/client/useDecisionView";
import type { CaseProjection, HomeView } from "@/server/projection";
import { AppHeader, SignedOut } from "./AppHeader";
import { DecisionPanel, type DecisionAction } from "./DecisionPanel";
import { PrivateLimit } from "./PrivateLimit";
import { Sheet } from "./Sheet";

const SEAT: Seat = "home";

const NOTICE_TEXT: Readonly<Record<string, string>> = {
  planned: "A service interruption was scheduled for your home.",
  changed: "The schedule changed. Check the new times below.",
  cancelled: "The earlier schedule was cancelled. A new plan will follow.",
};

const DURING: readonly string[] = ["Working", "Paused"];
const AFTER: readonly string[] = ["Verifying", "Closed"];

function serviceName(projection: CaseProjection): string {
  return projection.incident.service.charAt(0).toUpperCase() + projection.incident.service.slice(1);
}

function scheduleLead(projection: CaseProjection): string {
  const service = serviceName(projection);
  if (AFTER.includes(projection.incident.phase)) return `${service} was off during:`;
  if (DURING.includes(projection.incident.phase)) return `Work is under way. ${service} is off during:`;
  return `${service} will be off during:`;
}

function Schedule({ home, projection }: { home: HomeView; projection: CaseProjection }) {
  return (
    <section className="card home-hero" aria-labelledby="schedule-title">
      <p className="eyebrow">Your home</p>
      <h1 id="schedule-title" className="title">
        {home.unitCode}
      </h1>
      {home.windows.length > 0 ? (
        <>
          <p className="lede">
            {scheduleLead(projection)}
          </p>
          <ul className="windows tabular">
            {home.windows.map((window) => (
              <li key={window}>{window}</li>
            ))}
          </ul>
          <p className="muted small">
            {projection.incident.localDate} · times in {projection.incident.zone}
          </p>
        </>
      ) : home.affected ? (
        <p className="lede">Your home is part of a plan under review. You will get a notice with exact times once the manager approves one.</p>
      ) : (
        <p className="lede">Your home is not part of the current plan. Nothing changes for you.</p>
      )}
      {home.notices.length > 0 ? (
        <ul className="notices" aria-label="Notices">
          {[...home.notices].reverse().map((notice) => (
            <li key={`${notice.kind}-${notice.revision}`}>
              <span className={`chip chip-${notice.kind}`}>{notice.kind}</span> {NOTICE_TEXT[notice.kind] ?? ""}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** A household's single-column view: only their own home, schedule, private limit and entry visits. */
export function HomeScreen({ incidentId }: { incidentId: string }) {
  const { projection, state, lastSync, live, refresh } = useCase(SEAT, incidentId);
  const [attempt, setAttempt] = useState(0);
  const view = useDecisionView(SEAT, incidentId, projection?.incident.revision ?? null, { attempt, onConflict: refresh });
  const [slot, setSlot] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  if (state.kind === "signed-out") return <SignedOut message={state.message} />;
  if (!projection?.home) {
    return (
      <main id="main" className="page narrow">
        <p role="status" className="muted">
          {state.kind === "error" ? state.message : "Opening your home…"}
        </p>
      </main>
    );
  }
  const home = projection.home;
  const grant = home.grants.find((candidate) => candidate.ref === slot) ?? null;

  /** A limit is the household's intent, so a stale revision is retried once against the latest case. */
  const saveLimit = async (minutes: number | null) => {
    const send = (revision: number) => apiWrite(SEAT, `/api/v1/incidents/${incidentId}/limit`, "PUT", { expectedRevision: revision, minutes });
    try {
      await send(projection.incident.revision);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409 && error.body.currentRevision !== undefined)) throw error;
      await send(error.body.currentRevision);
    }
    await refresh();
  };

  const answer = async (status: "granted" | "withdrawn") => {
    if (!grant) return;
    setBusy(true);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/access`, "PUT", { expectedRevision: projection.incident.revision, grantRef: grant.ref, status });
      setMessage({ tone: "ok", text: status === "granted" ? `Entry allowed for ${grant.window}.` : `Entry withdrawn for ${grant.window}. Your other answers stay as they are.` });
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setMessage({ tone: "error", text: stale ? "The visit changed while you were answering. Check the latest times and answer again." : errorMessage(error) });
    } finally {
      setBusy(false);
      setSlot(null);
      await refresh();
    }
  };

  const handleAction = (action: DecisionAction) => {
    if (action.name === "PickSlot") setSlot(action.id);
    if (action.name === "OpenCheck") setChecking(true);
  };

  const confirmRecovery = async (status: "restored" | "still_out") => {
    setBusy(true);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/recovery`, "PUT", { expectedRevision: projection.incident.revision, status });
      setMessage({
        tone: "ok",
        text: status === "restored" ? "Thank you. Your home is marked as back to normal." : "Thank you. The building team now has a follow-up for your home.",
      });
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setMessage({ tone: "error", text: stale ? "The case changed. The latest state is shown; answer again." : errorMessage(error) });
    } finally {
      setBusy(false);
      setChecking(false);
      await refresh();
    }
  };

  const recoveryPanel = view.kind === "ready" && view.view.panel === "recovery";
  const currentAnswer = home.recovery.status === "restored" ? "back to normal" : home.recovery.status === "still_out" ? "still out" : null;

  return (
    <>
      <AppHeader building={projection.incident.buildingName} service={projection.incident.service} phase={projection.incident.phase} seat={`Home ${home.unitCode}`} lastSync={lastSync} live={live} />
      <main id="main" className="page narrow home">
        <Schedule home={home} projection={projection} />
        {message ? (
          <p className={`notice notice-${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>
            {message.text}
          </p>
        ) : null}
        {view.kind === "ready" ? (
          <section className="card" aria-labelledby="panel-title">
            <h2 id="panel-title" className="section-title">
              {recoveryPanel ? "After the work" : "Entry visits"}
            </h2>
            <p className="muted">
              {recoveryPanel
                ? currentAnswer
                  ? `You said your ${projection.incident.service} is ${currentAnswer}. You can change this answer at any time.`
                  : "The crew has finished. The case stays open until every affected home answers."
                : "The crew needs 15 minutes inside your home for each visit. Each answer is separate."}
            </p>
            <DecisionPanel view={view.view} host={hostData(projection, home.recovery.status !== null)} onAction={handleAction} updating={view.stale} />
            {view.fallback ? <p className="muted small">The live layout was unavailable, so the replay layout is shown.</p> : null}
          </section>
        ) : view.kind === "error" ? (
          <p role="alert" className="notice notice-error">
            {view.message}{" "}
            <button type="button" className="pill pill-quiet" onClick={() => setAttempt((value) => value + 1)}>
              Retry
            </button>
          </p>
        ) : null}
        {DURING.includes(projection.incident.phase) || AFTER.includes(projection.incident.phase) ? null : (
          <PrivateLimit key={home.unitCode} current={home.limitMinutes} onConfirm={saveLimit} />
        )}
      </main>
      <Sheet title={`Is your ${projection.incident.service} back?`} open={checking} onClose={() => setChecking(false)}>
        <p>Answer for your own home only. If it is still out, the building team gets a follow-up straight away.</p>
        <div className="sheet-actions">
          <button type="button" className="pill" onClick={() => confirmRecovery("restored")} disabled={busy}>
            Yes, it is back
          </button>
          <button type="button" className="pill pill-danger" onClick={() => confirmRecovery("still_out")} disabled={busy}>
            Still out
          </button>
          <button type="button" className="pill pill-quiet" onClick={() => setChecking(false)} disabled={busy}>
            Cancel
          </button>
        </div>
      </Sheet>
      <Sheet title={grant ? `Entry visit ${grant.window}` : "Entry visit"} open={grant !== null} onClose={() => setSlot(null)}>
        {grant ? (
          <>
            <p>
              Allow the crew into your home for this visit? Your answer covers only this time. Currently:{" "}
              <strong>{grant.status === "granted" ? "allowed" : grant.status === "withdrawn" ? "withdrawn" : "awaiting your answer"}</strong>.
            </p>
            <div className="sheet-actions">
              <button type="button" className="pill" onClick={() => answer("granted")} disabled={busy || grant.status === "granted"}>
                Allow this visit
              </button>
              <button type="button" className="pill pill-danger" onClick={() => answer("withdrawn")} disabled={busy || grant.status === "withdrawn"}>
                Withdraw
              </button>
              <button type="button" className="pill pill-quiet" onClick={() => setSlot(null)} disabled={busy}>
                Cancel
              </button>
            </div>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
