"use client";

import type { WorkAction, WindowState } from "@/domain/recovery";
import type { WorkView } from "@/server/projection";

const STATE_TEXT: Readonly<Record<WindowState, { symbol: string; label: string }>> = {
  pending: { symbol: "•", label: "Not started" },
  started: { symbol: "▶", label: "In progress" },
  restored: { symbol: "✓", label: "Service returned" },
  failed: { symbol: "✕", label: "Service did not return · paused" },
};

type Props = {
  readonly work: WorkView;
  readonly paused: boolean;
  readonly busy: boolean;
  readonly onAction: (ordinal: number, action: WorkAction) => void;
};

/** The crew's visit-by-visit log. Only the next permitted step is offered for each visit. */
export function WorkLog({ work, paused, busy, onAction }: Props) {
  const windows = work.windows;
  const next = windows.find((window) => window.state !== "restored");
  const allReturned = windows.length > 0 && windows.every((window) => window.state === "restored");
  const last = windows[windows.length - 1];
  return (
    <section className="card" aria-labelledby="work-title">
      <h2 id="work-title" className="section-title">
        Work log
      </h2>
      {paused ? (
        <p className="notice notice-error" role="status">
          Work is paused. Do not start the next visit until service returns and every needed entry is allowed.
        </p>
      ) : null}
      <ol className="plain-list work-list">
        {windows.map((window) => {
          const text = STATE_TEXT[window.state];
          const isNext = next?.ordinal === window.ordinal;
          return (
            <li key={window.ordinal} className={`work-row state-${window.state}`}>
              <span className="tabular">
                <strong>Visit {window.ordinal + 1}</strong> · {window.window}
                <span className="work-state">
                  <span aria-hidden="true">{text.symbol}</span> {text.label}
                </span>
              </span>
              <span className="work-actions">
                {isNext && window.state === "pending" ? (
                  <button type="button" className="pill" disabled={busy || paused} onClick={() => onAction(window.ordinal, "start")}>
                    Start visit {window.ordinal + 1}
                  </button>
                ) : null}
                {window.state === "started" || window.state === "failed" ? (
                  <button type="button" className="pill" disabled={busy} onClick={() => onAction(window.ordinal, "restored")}>
                    Service returned
                  </button>
                ) : null}
                {window.state === "started" ? (
                  <button type="button" className="pill pill-danger" disabled={busy} onClick={() => onAction(window.ordinal, "pause")}>
                    No return · pause
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      {allReturned && last ? (
        <button type="button" className="pill" disabled={busy} onClick={() => onAction(last.ordinal, "complete")}>
          Mark the job complete
        </button>
      ) : (
        <p className="muted small">Each visit needs a recorded return of service before the next one starts. Homes are asked to confirm only after the job is complete.</p>
      )}
    </section>
  );
}
