import type { Sql } from "./db";

export interface RevisionEvent {
  readonly eventId: string;
  readonly revision: number;
}

type Listener = (event: RevisionEvent) => void;

const BUS_KEY = Symbol.for("towerrelay.events");
type BusHolder = { [BUS_KEY]?: Map<string, Set<Listener>> };

function bus(): Map<string, Set<Listener>> {
  const holder = globalThis as BusHolder;
  holder[BUS_KEY] ??= new Map();
  return holder[BUS_KEY];
}

/** Listens for committed revisions of one incident. Events carry the revision only. */
export function subscribe(incidentId: string, listener: Listener): () => void {
  const listeners = bus().get(incidentId) ?? new Set<Listener>();
  listeners.add(listener);
  bus().set(incidentId, listeners);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) bus().delete(incidentId);
  };
}

/** Called only after a transaction commits, so a rolled-back change is never announced. */
export function publish(incidentId: string, event: RevisionEvent): void {
  for (const listener of bus().get(incidentId) ?? []) {
    try {
      listener(event);
    } catch {
      // A broken listener must not stop delivery to the others.
    }
  }
}

export async function latestEvent(db: Sql, incidentId: string): Promise<RevisionEvent | null> {
  const result = await db.query<{ id: string; revision: number }>(
    "SELECT id, revision FROM incident_event WHERE incident_id = $1 ORDER BY seq DESC LIMIT 1",
    [incidentId],
  );
  const row = result.rows[0];
  return row ? { eventId: row.id, revision: row.revision } : null;
}
