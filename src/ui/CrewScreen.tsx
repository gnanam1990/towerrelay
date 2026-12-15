"use client";

import { useState } from "react";
import { ApiError, apiWrite, errorMessage, type Seat } from "@/client/api";
import { useCase } from "@/client/useCase";
import { FIXTURE_OPTIONS, fixtureOptionInput } from "@/domain/fixtures";
import { formatWindow } from "@/domain/time";
import { AppHeader, SignedOut } from "./AppHeader";
import { Impact } from "./Impact";

const SEAT: Seat = "crew";

/** The crew console: the plan in force, entry answers by home, and options the technician can offer. */
export function CrewScreen({ incidentId }: { incidentId: string }) {
  const { projection, state, lastSync, live, refresh } = useCase(SEAT, incidentId);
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
  const approved = projection.approval ? projection.plan.choices.find((choice) => choice.optionId === projection.approval?.optionId) : undefined;
  const entries = projection.building.units.filter((unit) => unit.affected && unit.access !== null);

  const offer = async (id: string) => {
    const option = FIXTURE_OPTIONS.find((candidate) => candidate.id === id);
    if (!option) return;
    setBusy(id);
    try {
      await apiWrite(SEAT, `/api/v1/incidents/${incidentId}/options`, "POST", { expectedRevision: projection.incident.revision, option: fixtureOptionInput(option) });
      setMessage({ tone: "ok", text: `Option ${id} offered. Homes that need a visit are asked separately.` });
    } catch (error) {
      const stale = error instanceof ApiError && error.status === 409;
      setMessage({ tone: "error", text: stale ? "The case changed. The latest state is shown; offer again if still needed." : errorMessage(error) });
    } finally {
      setBusy(null);
      await refresh();
    }
  };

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
            <section className="card" aria-labelledby="plan-title">
              <h2 id="plan-title" className="section-title">
                Plan in force
              </h2>
              {approved ? (
                <p className="tabular">
                  <span className="chip chip-ok">✓ Approved</span> {approved.label} · {approved.windows} · {approved.homes} homes
                </p>
              ) : projection.incident.phase === "Blocked" ? (
                <p>
                  <span className="chip chip-blocked">✕ Blocked</span> No offered option is usable yet. Offer another option below.
                </p>
              ) : (
                <p className="muted">Waiting for the manager to approve a plan. Do not start work.</p>
              )}
            </section>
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
