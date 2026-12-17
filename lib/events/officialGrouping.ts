import type { Event } from "../../types/event.ts";

export type OfficialEventRow = {event: Event; href: string};
export type OfficialUpcomingRow =
  | {kind: "event"; row: OfficialEventRow}
  | {kind: "group"; key: string; title: string; rows: OfficialEventRow[]};
type GroupHint = {key: string; title: string; exactTitle: boolean};
const sourceTypes = new Set(["university", "department", "city", "tourism", "venue", "trusted_public"]);
const generic = new Set([
  "calendar", "main", "main calendar", "main university calendar", "university calendar", "campus calendar",
  "events", "event calendar", "university events", "campus events", "university events calendar", "official calendar",
  "school", "university", "campus", "school events", "student interest", "campus community", "community", "public",
  "unknown", "not listed", "tbd", "n a", "none", "other", "various", "multiple organizers",
  "texas a m", "texas a m university", "texas am", "texas am university", "tamu",
  "main university", "destination bryan", "visit college station", "bryan college station",
]);
const normalize = (value: string | null | undefined) => (value ?? "").normalize("NFKC").toLowerCase()
  .replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const named = (value: string | null | undefined) => {
  const text = value?.normalize("NFKC").replace(/\s+/g, " ").trim();
  return text && text.length <= 110 && !/[<>\u0000-\u001f\u007f\u202a-\u202e]/u.test(text) ? text : "";
};

function publisher(row: OfficialEventRow) {
  const {event} = row;
  if (!event.systemGenerated || event.sourceTrust !== "verified_source" || event.authorUserId || event.authorBrandId ||
      !event.source?.verifiedAt || !sourceTypes.has(event.source.sourceType) ||
      !Number.isFinite(Date.parse(event.eventStartAt))) return null;
  try {
    const url = new URL(row.href);
    const original = new URL(event.source.sourceUrl);
    if (url.href !== original.href || url.protocol !== "https:" || url.username || url.password || url.port ||
        !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(url.hostname) || /\.(?:localhost|local|internal)$/i.test(url.hostname)) return null;
    return url.hostname;
  } catch { return null; }
}

function isNamedOrganizer(label: string, sourceTitle: string, type: NonNullable<Event["source"]>["sourceType"] | undefined) {
  const value = normalize(label);
  if (!/\p{L}/u.test(value) || generic.has(value) || /\bcalendars?\b/.test(value)) return false;
  // School-wide, tourism and other publication names aren't presenters unless
  // this is a dedicated venue. Departments can still be genuine named hosts.
  if (/\b(?:university|college|school)(?: of [\p{L} ]+)?$/u.test(value) && !/\b(?:department|school of|college of)\b/.test(value)) return false;
  return type === "venue" || value !== normalize(sourceTitle);
}

function identity(row: OfficialEventRow): GroupHint | null {
  const {event} = row;
  const host = publisher(row);
  const scope = [event.campus, event.city].map(value => {
    const key = normalize(value);
    return /^(?:unknown|not listed|tbd|n a|none)$/.test(key) ? "" : key;
  });
  if (!host || !scope.some(Boolean)) return null;
  const sourceTitle = named(event.source?.sourceTitle);
  const title = named(event.title);
  const explicit = named(event.organizer);
  // Bounded and anchored: a mention in a description or in the middle of a
  // title isn't a presenter. Conservative verb exclusions avoid story headlines.
  const prefix = title.match(/^([\p{L}\p{N}][\p{L}\p{N} &'’./-]{1,65})\s+presents\s*[:–—-]?\s*([^\s:–—-].+)$/iu)?.[1]?.trim() ?? "";
  const plausiblePrefix = !/^(?:the )?(?:news|article|essay|guide|review|study|research|film|book)\b/i.test(prefix);
  const type = event.source?.sourceType;
  const organizer = isNamedOrganizer(explicit, sourceTitle, type) ? explicit
    : plausiblePrefix && isNamedOrganizer(prefix, sourceTitle, type) ? prefix
      : type === "venue" && isNamedOrganizer(sourceTitle, "", type) ? sourceTitle : "";
  if (organizer) {
    const opas = /^(?:msc )?opas$/i.test(organizer);
    const key = JSON.stringify([host, ...scope, "organizer", opas ? "opas" : normalize(organizer)]);
    return {key, title: `${opas ? "OPAS" : organizer} events`, exactTitle: false};
  }
  const venue = normalize(event.address || event.location);
  const matchingTitle = normalize(title);
  if (!venue || generic.has(venue) || !matchingTitle || generic.has(matchingTitle)) return null;
  return { key: JSON.stringify([host, normalize(sourceTitle), ...scope, "title", matchingTitle, venue]), title, exactTitle: true };
}

export function groupOfficialUpcomingEvents(rows: readonly OfficialEventRow[]): OfficialUpcomingRow[] {
  const candidates = new Map<string, {hint: GroupHint; rows: OfficialEventRow[]; starts: Set<number>}>();
  const memberships = new Map<OfficialEventRow, string>();
  for (const row of rows) {
    const hint = identity(row);
    if (!hint) continue;
    const group = candidates.get(hint.key);
    const start = Date.parse(row.event.eventStartAt);
    if (group) { group.rows.push(row); group.starts.add(start); }
    else candidates.set(hint.key, {hint, rows: [row], starts: new Set([start])});
    memberships.set(row, hint.key);
  }
  const rendered = new Set<string>();
  return rows.flatMap((row): OfficialUpcomingRow[] => {
    const key = memberships.get(row);
    const group = key ? candidates.get(key) : null;
    if (!key || !group || group.rows.length < 2 ||
        (group.hint.exactTitle && group.starts.size < 2)) {
      return [{kind: "event", row}];
    }
    if (rendered.has(key)) return [];
    rendered.add(key);
    return [{kind: "group", key, title: group.hint.title,
      rows: [...group.rows].sort((a, b) => Date.parse(a.event.eventStartAt) - Date.parse(b.event.eventStartAt) ||
        a.event.id.localeCompare(b.event.id))}];
  });
}
