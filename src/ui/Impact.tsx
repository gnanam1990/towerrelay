"use client";

import { useState } from "react";
import type { BuildingUnitView } from "@/server/projection";
import { FloorList } from "./FloorList";
import { Tower } from "./Tower";
import { unitStatus } from "./units";

type Props = {
  units: readonly BuildingUnitView[];
  floors: number;
  focusLabel: string | null;
};

type Mode = "cutaway" | "list";

/** The manager's left panel: impact summary, cutaway or floor list, legend and the selected home. */
export function Impact({ units, floors, focusLabel }: Props) {
  const [mode, setMode] = useState<Mode>("cutaway");
  const [selected, setSelected] = useState<string | null>(null);
  const affected = units.filter((unit) => unit.affected).length;
  const chosen = units.find((unit) => unit.code === selected) ?? null;

  return (
    <section className="impact" aria-labelledby="impact-title">
      <div className="impact-head">
        <div>
          <h2 id="impact-title" className="section-title">
            {floors} floors · {units.length} homes
          </h2>
          <p className="muted tabular" data-testid="impact-count">
            {focusLabel ? `${affected} affected of ${units.length} · ${focusLabel}` : `No plan selected · ${units.length} homes`}
          </p>
        </div>
        <div className="segmented" role="group" aria-label="Building view">
          <button type="button" aria-pressed={mode === "cutaway"} onClick={() => setMode("cutaway")}>
            Cutaway
          </button>
          <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>
            Floor list
          </button>
        </div>
      </div>
      {mode === "cutaway" ? <Tower units={units} selected={selected} onSelect={setSelected} /> : <FloorList units={units} selected={selected} onSelect={setSelected} />}
      <p className="unit-detail" aria-live="polite">
        {chosen ? (
          <>
            <strong>{chosen.code}</strong> · floor {chosen.floor} · {unitStatus(chosen).label}
          </>
        ) : (
          <span className="muted">Select a home for its status. Private limits are never shown.</span>
        )}
      </p>
      <ul className="legend" aria-label="Legend">
        <li>
          <span className="swatch tone-planned">•</span> Planned interruption
        </li>
        <li>
          <span className="swatch tone-ok">✓</span> Entry allowed
        </li>
        <li>
          <span className="swatch tone-waiting">?</span> Awaiting reply
        </li>
        <li>
          <span className="swatch tone-out">✕</span> Entry withdrawn
        </li>
      </ul>
    </section>
  );
}
