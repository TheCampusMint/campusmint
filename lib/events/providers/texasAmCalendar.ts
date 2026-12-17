import "server-only";

import type { EventCategory } from "../../../types/event.ts";
import { texasCalendarRanges } from "../refreshWindow.ts";
import type { DiscoveredEvent } from "../systemEventIngestion.ts";
import type { EventSourceAdapter } from "./types.ts";

type UnknownRecord = Record<string, unknown>;
const record = (value: unknown): UnknownRecord | null => typeof value === "object" && value !== null ? value as UnknownRecord : null;
const string = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : typeof value === "string" && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;

function plainText(value: unknown, maximum = 360) {
  const text = string(value)?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() ?? "";
  return text.slice(0, maximum);
}

function categoryFor(title: string, description: string): EventCategory {
  const value = `${title} ${description}`.toLocaleLowerCase();
  if (/volunteer|service|charity|donation/.test(value)) return "Volunteer";
  if (/career|employer|internship|job fair/.test(value)) return "Career";
  if (/football|game day|athletic|sport/.test(value)) return "Sports";
  if (/student org|organization|club/.test(value)) return "Clubs";
  return "Social";
}

export function normalizeTexasAmCalendarPayload(payload: unknown, verifiedAt = new Date().toISOString()): DiscoveredEvent[] {
  const root = record(payload); const rows = Array.isArray(root?.events) ? root.events : [];
  return rows.flatMap((row): DiscoveredEvent[] => {
    const event = record(record(row)?.event); if (!event) return [];
    const title = string(event.title); const sourceId = string(event.id); const url = string(event.localist_url) ?? string(event.url);
    const instances = Array.isArray(event.event_instances) ? event.event_instances : [];
    const instance = record(record(instances[0])?.event_instance);
    const startsAt = string(instance?.start) ?? string(event.start);
    const endsAt = string(instance?.end) ?? string(event.end);
    const location = string(event.location_name) ?? string(event.address);
    if (!title || !sourceId || !url || !startsAt || !location) return [];
    const start = new Date(startsAt); if (!Number.isFinite(start.getTime())) return [];
    const end = endsAt ? new Date(endsAt) : null;
    const description = plainText(event.description_text ?? event.description);
    const geo = record(event.geo);
    const latitude = number(geo?.latitude); const longitude = number(geo?.longitude);
    return [{
      id: `tamu-calendar-${sourceId}`,
      title,
      description,
      campus: "tamu",
      category: categoryFor(title, description),
      date: new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(start),
      time: new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" }).format(start),
      eventStartAt: start.toISOString(),
      ...(end && Number.isFinite(end.getTime()) && end > start ? { eventEndAt: end.toISOString() } : {}),
      timeZone: "America/Chicago",
      location,
      address: string(event.address),
      city: "College Station",
      latitude,
      longitude,
      organizer: string(record(event.department)?.name) ?? "Texas A&M University",
      audience: "Campus community",
      rsvpCount: 0,
      status: string(event.status) === "cancelled" ? "cancelled" : "scheduled",
      systemGenerated: true,
      sourceTrust: "verified_source",
      source: { sourceTitle: "Texas A&M University Events Calendar", sourceUrl: url, sourceType: "university", sourceEventId: sourceId, sourceUpdatedAt: string(event.updated_at), ingestedAt: verifiedAt, verifiedAt },
    }];
  });
}

// LiveWhale is still the official public feed during the Localist migration.
export function normalizeTexasAmLiveWhalePayload(payload: unknown, startsAt: Date, endsAt: Date, verifiedAt = new Date().toISOString()) {
  if (!Array.isArray(payload)) throw new Error("Texas A&M LiveWhale feed returned an unexpected format.");
  const seen = new Set<string>();
  const events = payload.slice(0, 1_000).flatMap((row): DiscoveredEvent[] => {
    const event = record(row);
    if (!event || event.is_canceled || event.is_online || event.timezone !== "America/Chicago") return [];
    if (Array.isArray(event.event_types_campus) && event.event_types_campus.length && !event.event_types_campus.includes("Bryan-College Station")) return [];
    const id = typeof event.id === "number" && Number.isSafeInteger(event.id) && event.id > 0 ? `livewhale-${event.id}` : null;
    const url = string(event.url);
    if (!id || !url || seen.has(id) || !/^https:\/\/calendar\.tamu\.edu\/(?:live\/events|[a-z0-9_-]+\/event)\/[0-9]+(?:[-/?#]|$)/.test(url)) return [];
    const start = new Date(string(event.date_iso) ?? "");
    const end = new Date(string(event.date2_iso) ?? "");
    if (!(start <= endsAt && (start >= startsAt || (end > start && end >= startsAt)))) return [];
    const [candidate] = normalizeTexasAmCalendarPayload({ events: [{ event: {
      id, url, title: plainText(event.title, 180), description: event.description,
      start: event.date_iso, end: event.date2_iso,
      location_name: plainText(event.location_title ?? event.location, 180),
      geo: { latitude: event.location_latitude, longitude: event.location_longitude },
      department: { name: plainText(event.group_title, 180) },
    } }] }, verifiedAt);
    if (!candidate || candidate.latitude == null || candidate.longitude == null ||
        Math.abs(candidate.latitude) > 90 || Math.abs(candidate.longitude) > 180) return [];
    seen.add(id);
    return [candidate];
  });
  return events;
}

async function readCalendarJson(response: Response): Promise<unknown> {
  const maximum = 5 * 1024 * 1024;
  if (!response.body || !response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new Error("Texas A&M calendar did not return JSON.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let contents = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximum) {
        await reader.cancel();
        throw new Error("Texas A&M calendar feed exceeded the download limit.");
      }
      contents += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(contents + decoder.decode());
}

export const texasAmCalendarAdapter: EventSourceAdapter = {
  id: "tamu-localist-v2",
  campusId: "tamu",
  name: "Texas A&M University Events Calendar",
  sourceUrl: "https://calendar.tamu.edu/",
  refreshEveryMinutes: 360,
  automation: "enabled",
  async fetchEvents({ startsAt, endsAt }) {
    const params = new URLSearchParams({ start: startsAt.toISOString().slice(0, 10), end: endsAt.toISOString().slice(0, 10), pp: "100" });
    const response = await fetch(`https://calendar.tamu.edu/api/2/events?${params}`, { headers: { Accept: "application/json", "User-Agent": "CampusMintEventIndexer/1.0" }, next: { revalidate: 900 }, redirect: "error", signal: AbortSignal.timeout(7_000) });
    if (response.status === 404 || response.status === 410) {
      const windows = texasCalendarRanges(startsAt, endsAt);
      const result = new Map<string, DiscoveredEvent>();
      for (let index = 0; index < windows.length; index += 3) {
        const sections = await Promise.all(windows.slice(index, index + 3).map(async range => {
          const url = `https://calendar.tamu.edu/live/json/events/start_date/${range.start}/end_date/${range.end}/max/1000`;
          const fallback = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "CampusMintEventIndexer/1.0" },
            next: { revalidate: range.revalidate }, redirect: "error", signal: AbortSignal.timeout(7_000) });
          if (!fallback.ok) throw new Error(`Texas A&M LiveWhale calendar returned ${fallback.status}.`);
          const payload = await readCalendarJson(fallback);
          if (Array.isArray(payload) && payload.length >= 1000) throw new Error("Texas A&M calendar window reached its source cap.");
          return normalizeTexasAmLiveWhalePayload(payload, startsAt, endsAt);
        }));
        for (const row of sections.flat()) {
          const id = row.source.sourceEventId;
          const previous = id ? result.get(id) : undefined;
          if (id && (!previous || row.eventStartAt < previous.eventStartAt)) result.set(id, row);
        }
      }
      return [...result.values()];
    }
    if (!response.ok) throw new Error(`Texas A&M calendar returned ${response.status}.`);
    const payload: unknown = await readCalendarJson(response);
    if (!Array.isArray(record(payload)?.events)) throw new Error("Texas A&M Localist feed returned an unexpected format.");
    return normalizeTexasAmCalendarPayload(payload);
  },
};
