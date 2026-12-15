import type { BuildingUnitView } from "@/server/projection";

export type Tone = "idle" | "planned" | "waiting" | "out" | "ok";

export interface UnitStatus {
  readonly symbol: string;
  readonly label: string;
  readonly tone: Tone;
}

/** Text, symbol and tone for one home in the manager's building view. Color is never the only signal. */
export function unitStatus(unit: BuildingUnitView): UnitStatus {
  if (!unit.affected) return { symbol: "", label: "Not affected", tone: "idle" };
  if (unit.recovery === "restored") return { symbol: "✓", label: "Service confirmed back", tone: "ok" };
  if (unit.recovery === "still_out") return { symbol: "✕", label: "Still out · follow-up open", tone: "out" };
  if (unit.recovery === "unknown") return { symbol: "?", label: "No reply yet", tone: "waiting" };
  if (unit.access === "withdrawn") return { symbol: "✕", label: "Planned · entry withdrawn", tone: "out" };
  if (unit.access === "requested") return { symbol: "?", label: "Planned · entry awaiting reply", tone: "waiting" };
  if (unit.access === "granted") return { symbol: "✓", label: "Planned · entry allowed", tone: "ok" };
  return { symbol: "•", label: "Planned interruption", tone: "planned" };
}

export function floorsDescending(units: readonly BuildingUnitView[]): { floor: number; units: BuildingUnitView[] }[] {
  const byFloor = new Map<number, BuildingUnitView[]>();
  for (const unit of units) byFloor.set(unit.floor, [...(byFloor.get(unit.floor) ?? []), unit]);
  return [...byFloor.entries()]
    .sort(([a], [b]) => b - a)
    .map(([floor, list]) => ({ floor, units: [...list].sort((left, right) => left.position.localeCompare(right.position)) }));
}
