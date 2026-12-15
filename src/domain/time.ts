export const MINUTES_PER_DAY = 1440;

function assertMinute(minutes: number): void {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MINUTES_PER_DAY) {
    throw new RangeError(`Minute ${minutes} is outside the day.`);
  }
}

/** Minutes from local midnight as HH:MM. */
export function formatMinutes(minutes: number): string {
  assertMinute(minutes);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function formatWindow(window: readonly [number, number]): string {
  return `${formatMinutes(window[0])}–${formatMinutes(window[1])}`;
}

/** Offset of a named IANA zone from UTC, in minutes, at a given instant. */
function zoneOffsetMinutes(instant: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

/**
 * Converts a local date and minute in a named zone to a UTC ISO instant. Rejects local
 * times that do not exist or are ambiguous in that zone.
 */
export function toUtcIso(localDate: string, minutes: number, zone: string): string {
  assertMinute(minutes);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) throw new RangeError(`Invalid local date ${localDate}.`);
  const naive = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) + minutes * 60_000;
  const DAY = 86_400_000;
  // Every offset the zone uses around this date; a local time is valid for an offset that maps back to itself.
  const offsets = new Set([naive - DAY, naive, naive + DAY].map((probe) => zoneOffsetMinutes(new Date(probe), zone)));
  const instants = [...offsets].map((offset) => naive - offset * 60_000).filter((instant, index, all) => all.indexOf(instant) === index);
  const valid = instants.filter((instant) => naive - zoneOffsetMinutes(new Date(instant), zone) * 60_000 === instant);
  if (valid.length !== 1) throw new RangeError(`Local time ${localDate} ${formatMinutes(minutes)} is ambiguous or missing in ${zone}.`);
  return new Date(valid[0] as number).toISOString();
}
