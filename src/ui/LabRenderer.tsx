"use client";

import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { useState } from "react";
import { decisionLibrary, HostDataContext, type HostData } from "./library";

const host: HostData = {
  options: {
    ONE: { id: "ONE", label: "One visit", homes: 12, windows: "10:00–11:15", longest: 75, householdMinutes: 900, visits: 1, fits: false, reason: "Exceeds a private household limit" },
    SPLIT: { id: "SPLIT", label: "Two visits", homes: 12, windows: "10:00–10:45, 14:00–14:45", longest: 45, householdMinutes: 1080, visits: 2, fits: true, reason: "" },
  },
  slots: {},
  checks: {},
  blocked: {},
};

const program = `root = Panel("Compare authorized plans", [cmp])
cmp = PlanComparison(["SPLIT", "ONE"], "SPLIT", @Review("SPLIT"))`;

export function LabRenderer() {
  const [events, setEvents] = useState<readonly ActionEvent[]>([]);
  const last = events.at(-1);
  return (
    <div>
      <HostDataContext.Provider value={host}>
        <Renderer response={program} library={decisionLibrary} onAction={(event) => setEvents((prev) => [...prev, event])} />
      </HostDataContext.Provider>
      <p role="status">Actions received: {events.length}</p>
      {last ? <p>Last action: {`${last.type} ${JSON.stringify(last.params)}`}</p> : null}
    </div>
  );
}
