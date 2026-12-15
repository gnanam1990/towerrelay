"use client";

import type { RecoveryView } from "@/server/projection";

type Props = {
  readonly recovery: RecoveryView;
  readonly closed: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
};

/** Verification for the manager: who is back, who is still out and who has not replied. */
export function FollowUp({ recovery, closed, busy, onClose }: Props) {
  const complete = recovery.confirmed === recovery.total && recovery.total > 0;
  return (
    <section className="card follow-up" aria-labelledby="follow-title">
      <h2 id="follow-title" className="section-title">
        {closed ? "Case closed" : "Follow-up"}
      </h2>
      <p className="verified tabular" data-testid="verified-count">
        <strong>{recovery.confirmed}</strong> of {recovery.total} verified
      </p>
      <div className="meter" role="progressbar" aria-label="Homes verified" aria-valuemin={0} aria-valuemax={recovery.total} aria-valuenow={recovery.confirmed}>
        <span style={{ width: `${recovery.total ? (recovery.confirmed / recovery.total) * 100 : 0}%` }} />
      </div>
      <h3 className="queue-title">Still out</h3>
      {recovery.followUps.length === 0 ? (
        <p className="muted small">No home has reported a problem.</p>
      ) : (
        <ul className="plain-list">
          {recovery.followUps.map((followUp) => (
            <li key={followUp.unit} className="queue-row queue-out">
              <span>
                <span aria-hidden="true">✕</span> <strong>{followUp.unit}</strong> · follow-up opened at revision {followUp.openedRevision}
              </span>
              <span className="chip chip-cancelled">Needs a visit</span>
            </li>
          ))}
        </ul>
      )}
      <h3 className="queue-title">No reply yet</h3>
      {recovery.unknown.length === 0 ? (
        <p className="muted small">Every affected home has replied.</p>
      ) : (
        <ul className="plain-list">
          {recovery.unknown.map((unit) => (
            <li key={unit} className="queue-row queue-unknown">
              <span>
                <span aria-hidden="true">?</span> <strong>{unit}</strong> · not counted as restored
              </span>
            </li>
          ))}
        </ul>
      )}
      {closed ? (
        <p className="notice notice-ok" role="status">
          All {recovery.total} homes confirmed. A corrected answer from any home reopens the case.
        </p>
      ) : (
        <>
          <button type="button" className="pill" onClick={onClose} disabled={busy || !complete} aria-describedby="close-hint">
            Close the case
          </button>
          <p id="close-hint" className="muted small">
            {complete ? "Every affected home has confirmed." : `Closing needs all ${recovery.total} homes to confirm. ${recovery.total - recovery.confirmed} still to go.`}
          </p>
        </>
      )}
    </section>
  );
}
