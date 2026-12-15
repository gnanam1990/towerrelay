"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, openDemoSeat, type Seat } from "@/client/api";

const FEATURED: readonly { unit: string; note: string }[] = [
  { unit: "5B", note: "sets a private limit" },
  { unit: "7B", note: "answers entry visits" },
  { unit: "9B", note: "on the affected riser" },
  { unit: "12B", note: "top of the riser" },
];

const UNITS = Array.from({ length: 12 }, (_, floor) => ["A", "B", "C", "D"].map((position) => `${floor + 1}${position}`)).flat();

const ROUTE: Readonly<Record<Seat, string>> = { manager: "/manager", crew: "/crew", home: "/home" };

/** Demo-only seat picker. Each choice goes through the real invite and session path. */
export function SeatPicker({ canReset }: { canReset: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unit, setUnit] = useState("5B");
  const [resetDone, setResetDone] = useState(false);

  const open = async (seat: Seat, chosen?: string) => {
    setBusy(chosen ?? seat);
    setError(null);
    try {
      await openDemoSeat(seat, chosen);
      router.push(ROUTE[seat]);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(null);
    }
  };

  const reset = async () => {
    setBusy("reset");
    setError(null);
    try {
      const response = await fetch("/api/v1/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error("reset failed");
      setResetDone(true);
    } catch {
      setError("The sandbox could not be reset. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="seats">
      <section className="seat-group" aria-labelledby="seat-staff">
        <h2 id="seat-staff" className="section-title">
          Building staff
        </h2>
        <div className="seat-cards">
          <button type="button" className="seat-card" onClick={() => open("manager")} disabled={busy !== null}>
            <strong>Building manager</strong>
            <span className="muted">Compares plans and approves one</span>
          </button>
          <button type="button" className="seat-card" onClick={() => open("crew")} disabled={busy !== null}>
            <strong>Water crew</strong>
            <span className="muted">Offers options and records work</span>
          </button>
        </div>
      </section>
      <section className="seat-group" aria-labelledby="seat-homes">
        <h2 id="seat-homes" className="section-title">
          Households
        </h2>
        <div className="seat-cards">
          {FEATURED.map((featured) => (
            <button key={featured.unit} type="button" className="seat-card" onClick={() => open("home", featured.unit)} disabled={busy !== null}>
              <strong>Home {featured.unit}</strong>
              <span className="muted">{featured.note}</span>
            </button>
          ))}
        </div>
        <div className="seat-other">
          <label htmlFor="any-home">Any other home</label>
          <select id="any-home" value={unit} onChange={(event) => setUnit(event.target.value)}>
            {UNITS.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <button type="button" className="pill pill-quiet" onClick={() => open("home", unit)} disabled={busy !== null}>
            Open home {unit}
          </button>
        </div>
      </section>
      <p className="muted small">Tip: open the manager, the crew and a home in separate tabs. Each tab keeps its own seat, and changes sync live.</p>
      {error ? (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      ) : null}
      {canReset ? (
        <p className="reset-row">
          <button type="button" className="pill pill-quiet" onClick={reset} disabled={busy !== null}>
            {busy === "reset" ? "Resetting…" : "Reset this sandbox"}
          </button>
          <span role="status" className="muted small">
            {resetDone ? "Fresh Harbor House case seeded. Open a seat to start again." : "Seed: Harbor House, water riser B."}
          </span>
        </p>
      ) : null}
    </div>
  );
}
