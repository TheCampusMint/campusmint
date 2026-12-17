const DAY = 86_400_000;
const dateInTexas = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Chicago",
});
export const officialEventRangeLimit = 10;

export function texasCalendarRanges(start: Date, end: Date) {
  const day = (value: Date) => {
    const parts = Object.fromEntries(dateInTexas.formatToParts(value).map(part => [part.type, part.value]));
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`);
  };
  // Include one prior local calendar day for overnight events. Successive
  // ranges overlap at midnight because the provider end day is inclusive.
  let first = day(start) - DAY;
  const last = day(end) + DAY;
  const all: Array<{ start: string; end: string; revalidate: number }> = [];
  const iso = (millis: number) => new Date(millis).toISOString().slice(0, 10);
  while (first < last && all.length < officialEventRangeLimit) {
    const next = Math.min(first + 14 * DAY, last);
    all.push({ start: iso(first), end: iso(next), revalidate: all.length === 0 ? 900 : 21_600 });
    first = next;
  }
  if (first < last) throw Error("Event import window exceeds the configured bounds.");
  return all;
}

const timestampFields = new Set(["starts_at", "ends_at", "source_updated_at"]);
const numericFields = new Set(["latitude", "longitude", "distance_from_campus_miles"]);
const observationFields = new Set(["ingested_at", "verified_at"]);
export function eventWriteRequired(incoming: Record<string, unknown>, existing?: Record<string, unknown>) {
  if (!existing) return true;
  return Object.entries(incoming).some(([key, value]) => {
    if (observationFields.has(key)) return false;
    const stored = existing[key];
    if (value === null || stored === null || value === undefined || stored === undefined) return (value ?? null) !== (stored ?? null);
    if (timestampFields.has(key)) return Date.parse(String(value)) !== Date.parse(String(stored));
    if (numericFields.has(key)) return Math.abs(Number(value) - Number(stored)) > 0.00001;
    return value !== stored;
  });
}

export function officialEventSourceUrl(raw: unknown, sourceHome: string) {
  if (typeof raw !== "string" || raw.length > 1000) return false;
  try {
    const url = new URL(raw), home = new URL(sourceHome);
    return url.protocol === "https:" && url.origin === home.origin && !url.username && !url.password;
  } catch { return false; }
}

export function scheduledRefreshStatus(outcomes: readonly { error?: string }[]) {
  return outcomes.length > 0 && outcomes.every(row => !row.error) ? 200 : 503;
}
