"use client";

import { useEffect, useState } from "react";
import type { DecisionView } from "@/ui/DecisionPanel";
import { ApiError, apiWrite, type Seat } from "./api";

export type ViewState = { kind: "loading" } | { kind: "none" } | { kind: "ready"; view: DecisionView; fallback: string | null } | { kind: "error"; message: string };

type Loaded = { key: string; state: ViewState };

/** Requests the validated OpenUI program for the revision on screen. A changed revision re-requests it. */
export function useDecisionView(seat: Seat, incidentId: string, revision: number | null, attempt = 0): ViewState {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${seat}:${incidentId}:${revision}:${attempt}`;

  useEffect(() => {
    if (revision === null) return;
    let cancelled = false;
    apiWrite<{ view: DecisionView; fallback: string | null } | null>(seat, `/api/v1/incidents/${incidentId}/view`, "POST", { revision })
      .then((result) => {
        if (!cancelled) setLoaded({ key, state: result ? { kind: "ready", view: result.view, fallback: result.fallback } : { kind: "none" } });
      })
      .catch((error: unknown) => {
        // A 409 means a newer revision is on its way through the case stream; keep the skeleton.
        if (cancelled || (error instanceof ApiError && error.status === 409)) return;
        setLoaded({ key, state: { kind: "error", message: "The decision panel did not load." } });
      });
    return () => {
      cancelled = true;
    };
  }, [seat, incidentId, revision, key]);

  return loaded?.key === key ? loaded.state : { kind: "loading" };
}
