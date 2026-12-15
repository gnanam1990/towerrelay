"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CaseProjection } from "@/server/projection";
import { ApiError, apiGet, type Seat } from "./api";

const POLL_MS = 10_000;

export type LoadState = { kind: "loading" } | { kind: "signed-out"; message: string } | { kind: "error"; message: string } | { kind: "ready" };

export interface CaseState {
  readonly projection: CaseProjection | null;
  readonly state: LoadState;
  readonly lastSync: Date | null;
  readonly live: boolean;
  readonly refresh: () => Promise<void>;
}

/**
 * The member's authorized projection kept fresh by server-sent revision events, with polling
 * as the fallback whenever the stream is down. Events carry only a revision number.
 */
export function useCase(seat: Seat, incidentId: string): CaseState {
  const [projection, setProjection] = useState<CaseProjection | null>(null);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [live, setLive] = useState(false);
  // A refresh that failed (offline, server restarting) leaves the screen stale until one succeeds.
  const staleRef = useRef(false);
  const [stale, setStaleState] = useState(false);
  const setStale = useCallback((value: boolean) => {
    staleRef.current = value;
    setStaleState(value);
  }, []);
  const revisionRef = useRef(-1);

  const apply = useCallback((next: CaseProjection) => {
    revisionRef.current = next.incident.revision;
    setProjection(next);
    setState({ kind: "ready" });
    setLastSync(new Date());
    setStale(false);
  }, [setStale]);

  const fail = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status === 401) {
      setState({ kind: "signed-out", message: error.body.message });
      return;
    }
    setStale(true);
    setState((previous) => (previous.kind === "ready" ? previous : { kind: "error", message: "Could not load the case. Retrying…" }));
  }, [setStale]);

  const refresh = useCallback(() => apiGet<CaseProjection>(seat, `/api/v1/incidents/${incidentId}`).then(apply, fail), [seat, incidentId, apply, fail]);

  useEffect(() => {
    apiGet<CaseProjection>(seat, `/api/v1/incidents/${incidentId}`).then(apply, fail);
    const source = new EventSource(`/api/v1/incidents/${incidentId}/events?slot=${seat}`);
    source.onopen = () => setLive(true);
    source.onerror = () => setLive(false);
    source.onmessage = (message) => {
      try {
        const { revision } = JSON.parse(message.data) as { revision: number };
        if (revision !== revisionRef.current) void refresh();
        else setLastSync(new Date());
      } catch {
        void refresh();
      }
    };
    const poll = setInterval(() => {
      if (source.readyState !== EventSource.OPEN || staleRef.current) void refresh();
    }, POLL_MS);
    // An old device coming back online catches up at once instead of waiting for the next poll.
    const reconnect = () => void refresh();
    window.addEventListener("online", reconnect);
    return () => {
      window.removeEventListener("online", reconnect);
      clearInterval(poll);
      source.close();
    };
  }, [seat, incidentId, refresh, apply, fail]);

  return { projection, state, lastSync, live: live && !stale, refresh };
}
