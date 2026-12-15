/** A verified service topology: which units depend on which group for one service and map version. */
export interface Topology {
  readonly mapVersion: number;
  readonly units: readonly string[];
  readonly groups: Readonly<Record<string, readonly string[]>>;
}

export class ScopeError extends Error {
  constructor(
    readonly reason: "unknown_group" | "stale_map",
    message: string,
  ) {
    super(message);
    this.name = "ScopeError";
  }
}

/** Every problem that makes a topology unusable for planning. Empty means valid. */
export function validateTopology(topology: Topology): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const unit of topology.units) {
    if (seen.has(unit)) problems.push(`duplicate unit ${unit}`);
    seen.add(unit);
  }
  const covered = new Set<string>();
  for (const [group, members] of Object.entries(topology.groups)) {
    if (members.length === 0) problems.push(`group ${group} is empty`);
    if (new Set(members).size !== members.length) problems.push(`group ${group} lists a unit twice`);
    for (const member of members) {
      if (!seen.has(member)) problems.push(`group ${group} names unknown unit ${member}`);
      covered.add(member);
    }
  }
  for (const unit of seen) {
    if (!covered.has(unit)) problems.push(`unit ${unit} has no service edge`);
  }
  return problems;
}

/** The units a group affects. Never inferred from geometry: only the verified map is used. */
export function resolveScope(topology: Topology, mapVersion: number, group: string): string[] {
  if (mapVersion !== topology.mapVersion) {
    throw new ScopeError("stale_map", `Map version ${mapVersion} does not match the verified map version ${topology.mapVersion}.`);
  }
  const members = Object.hasOwn(topology.groups, group) ? topology.groups[group] : undefined;
  if (!members) throw new ScopeError("unknown_group", `Unknown group ${group}.`);
  return [...members];
}
