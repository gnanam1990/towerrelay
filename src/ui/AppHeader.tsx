"use client";

import Link from "next/link";
import { PHASE_TEXT } from "@/client/host";

type Props = {
  building: string;
  service: string;
  phase: string | null;
  seat: string;
  lastSync: Date | null;
  live: boolean;
};

function syncLabel(lastSync: Date | null, live: boolean): string {
  if (!lastSync) return "Connecting…";
  const time = lastSync.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return live ? `Synced ${time}` : `Reconnecting · last synced ${time}`;
}

/** The persistent strip: building, service and phase, who you are, the demo badge and last sync. */
export function AppHeader({ building, service, phase, seat, lastSync, live }: Props) {
  const serviceText = service ? service.charAt(0).toUpperCase() + service.slice(1) : "";
  return (
    <header className="app-header">
      <div className="app-brand">
        <Link href="/" className="brand-mark" aria-label="TowerRelay home">
          TowerRelay
        </Link>
        <span className="app-building">{building}</span>
        {phase ? (
          <span className="muted">
            {serviceText} · {PHASE_TEXT[phase] ?? phase}
          </span>
        ) : null}
      </div>
      <div className="app-meta">
        <span className="chip chip-quiet">{seat}</span>
        <span className="chip chip-demo">Synthetic property · demo</span>
        <span className={live ? "sync is-live" : "sync"} role="status">
          {syncLabel(lastSync, live)}
        </span>
      </div>
    </header>
  );
}

export function SignedOut({ message }: { message: string }) {
  return (
    <main id="main" className="page narrow">
      <h1 className="title">Choose who you are</h1>
      <p className="lede">{message}</p>
      <Link className="pill" href="/">
        Open the demo seats
      </Link>
    </main>
  );
}
