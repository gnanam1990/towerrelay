import { evaluate, type PlanResult } from "@/domain/rank";
import type { Sql } from "./db";
import { listGrants } from "./grantStore";
import type { Incident } from "./incidents";

/** Builds the planner snapshot from current records. Limits stay on the server. */
export async function loadPlan(db: Sql, incident: Incident, now: Date = new Date()): Promise<PlanResult> {
  const limits = await db.query<{ unit_code: string; minutes: number }>("SELECT unit_code, minutes FROM limit_record WHERE incident_id = $1", [incident.id]);
  const caps: Record<string, number> = Object.create(null) as Record<string, number>;
  for (const row of limits.rows) caps[row.unit_code] = row.minutes;
  const grants = await listGrants(db, incident.id);
  return evaluate({
    service: incident.service,
    crew: incident.crew,
    now,
    caps,
    grants,
    options: incident.options.map((option) => ({
      id: option.id,
      affected: option.affected,
      windows: option.windows,
      verifiedReturnBetween: option.verifiedReturnBetween,
      entries: option.entries,
    })),
  });
}
