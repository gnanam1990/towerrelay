"use client";

import { useEffect, useRef, useState } from "react";
import type { DecisionView } from "@/ui/DecisionPanel";
import { ApiError, apiWrite, type Seat } from "./api";

export type ViewState =
  | { kind: "loading" }
  | { kind: "none" }
  /** stale: the panel belongs to an earlier revision and is shown read-only until the new one arrives. */
  | { kind: "ready"; view: DecisionView; fallback: string | null; stale: boolean }
  | { kind: "error"; message: string };

type Loaded = { key: string; scope: string; state: ViewState };

export interface ViewOptions {
  /** Bump to ask again after an error. */
  readonly attempt?: number;
  /** Called when the server is ahead of this revision, so the screen can fetch the current case. */
  readonly onConflict?: () => void;
}

/**
 * Requests the validated OpenUI program for the revision on screen. While a newer revision loads,
 * the previous panel stays visible but read-only instead of dropping back to a skeleton.
 */
export function useDecisionView(seat: Seat, incidentId: string, revision: number | null, { attempt = 0, onConflict }: ViewOptions = {}): ViewState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const conflict = useRef(onConflict);
  useEffect(() => {
    conflict.current = onConflict;
  }, [onConflict]);
  const scope = `${seat}:${incidentId}`;
  const key = `${scope}:${revision}:${attempt}`;

  useEffect(() => {
    if (revision === null) return;
    let cancelled = false;
    apiWrite<{ view: DecisionView; fallback: string | null } | null>(seat, `/api/v1/incidents/${incidentId}/view`, "POST", { revision })
      .then((result) => {
        if (!cancelled) setLoaded({ key, scope, state: result ? { kind: "ready", view: result.view, fallback: result.fallback, stale: false } : { kind: "none" } });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // A 409 means the case moved on. Keep what is shown and fetch the current case rather than
        // waiting for the stream, which may be closed.
        if (error instanceof ApiError && error.status === 409) {
          conflict.current?.();
          return;
        }
        setLoaded({ key, scope, state: { kind: "error", message: "The decision panel did not load." } });
      });
    return () => {
      cancelled = true;
    };
  }, [seat, incidentId, revision, key, scope]);

  if (loaded?.key === key) return loaded.state;
  if (loaded?.scope === scope && loaded.state.kind === "ready") return { ...loaded.state, stale: true };
  return { kind: "loading" };
}
