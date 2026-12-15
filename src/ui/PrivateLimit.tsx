"use client";

import { useId, useState } from "react";

const MIN_MINUTES = 1;
const MAX_MINUTES = 1440;
const INVALID_MESSAGE = "Enter whole minutes from 1 to 1440.";

type Props = {
  current: number | null;
  onConfirm: (minutes: number | null) => Promise<void> | void;
};

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; minutes: number | null } | { kind: "failed" };

function parseDraft(draft: string): number | null {
  if (!/^\d{1,4}$/.test(draft.trim())) return null;
  const minutes = Number(draft.trim());
  return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? minutes : null;
}

/**
 * A resident's private maximum continuous outage. Nothing is sent until the resident previews and
 * confirms; the value is shared only with the planner, never with neighbours or the manager.
 */
export function PrivateLimit({ current, onConfirm }: Props) {
  const inputId = useId();
  const hintId = useId();
  const [draft, setDraft] = useState(current === null ? "" : String(current));
  const [preview, setPreview] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState<number | null>(current);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const handlePreview = () => {
    const minutes = parseDraft(draft);
    setInvalid(minutes === null);
    setPreview(minutes);
    setStatus({ kind: "idle" });
  };

  const save = async (minutes: number | null) => {
    setStatus({ kind: "saving" });
    try {
      await onConfirm(minutes);
      setSaved(minutes);
      setPreview(null);
      if (minutes === null) setDraft("");
      setStatus({ kind: "saved", minutes });
    } catch {
      setStatus({ kind: "failed" });
    }
  };

  const busy = status.kind === "saving";

  return (
    <section className="card private-limit" aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`}>Your private maximum</h3>
      <p className="muted" id={hintId}>
        Only the planner uses this. Neighbours and the manager never see it.
      </p>
      <p className="current-limit">{saved === null ? "No maximum set" : `Current maximum: ${saved} min`}</p>
      <div className="field">
        <label htmlFor={inputId}>Longest time without water you can manage (minutes)</label>
        <input
          id={inputId}
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={hintId}
          aria-invalid={invalid}
          value={draft}
          disabled={busy}
          onChange={(event) => {
            setDraft(event.target.value);
            setPreview(null);
            setInvalid(false);
          }}
        />
      </div>
      {invalid && (
        <p className="field-error" role="alert">
          {INVALID_MESSAGE}
        </p>
      )}
      <div className="actions">
        <button type="button" className="button secondary" onClick={handlePreview} disabled={busy}>
          Preview
        </button>
        {saved !== null && (
          <button type="button" className="button ghost" onClick={() => save(null)} disabled={busy}>
            Remove my maximum
          </button>
        )}
      </div>
      {preview !== null && (
        <div className="preview">
          <p>Plans will keep your water off for at most {preview} minutes in a row, or be marked blocked.</p>
          <button type="button" className="button primary" onClick={() => save(preview)} disabled={busy}>
            Confirm {preview} minutes
          </button>
        </div>
      )}
      <p role="status" aria-live="polite" className="status-line">
        {status.kind === "saving" && "Saving…"}
        {status.kind === "saved" && (status.minutes === null ? "Saved privately. No maximum set." : `Saved privately: ${status.minutes} minutes.`)}
      </p>
      {status.kind === "failed" && (
        <p role="alert" className="field-error">
          Not saved. Check your connection and confirm again; your draft is kept.
        </p>
      )}
    </section>
  );
}
