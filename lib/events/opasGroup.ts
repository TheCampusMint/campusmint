import type { Event } from "../../types/event.ts";

export type OfficialEventRow = {event: Event; href: string};
export type OfficialUpcomingRow =
  | {kind: "event"; row: OfficialEventRow}
  | {kind: "opas"; rows: OfficialEventRow[]};

/** Presentation-only grouping. An OPAS series is not a database event or club. */
export function isOfficialOpasPerformance({ event, href }: OfficialEventRow) {
  const title = event.title.trim();
  if (event.campus !== "tamu" || !event.systemGenerated || event.sourceTrust !== "verified_source" ||
      event.authorUserId || event.authorBrandId || event.source?.sourceType !== "university" ||
      !event.source.verifiedAt || !/^opas\s+presents\b\s*[:–—-]?\s*\S/i.test(title) ||
      !Number.isFinite(Date.parse(event.eventStartAt))) return false;
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" || url.hostname !== "calendar.tamu.edu" || url.username || url.password || url.port) return false;
    return /^\/opas\/event\/\d+(?:[-/]|$)/i.test(url.pathname) ||
      /^\/live\/events\/\d+-opas-presents(?:-|$)/i.test(url.pathname) ||
      (/^\/live\/events\/\d+(?:[-/]|$)/i.test(url.pathname) && /^opas$/i.test(event.organizer?.trim() ?? ""));
  } catch { return false; }
}

export function groupOfficialUpcomingEvents(rows: readonly OfficialEventRow[]): OfficialUpcomingRow[] {
  const matched = rows.filter(isOfficialOpasPerformance);
  if (matched.length < 2) return rows.map(row => ({ kind: "event", row }));
  const sorted = [...matched].sort((a, b) => Date.parse(a.event.eventStartAt) - Date.parse(b.event.eventStartAt) ||
    a.event.id.localeCompare(b.event.id));
  const matches = new Set(matched);
  let added = false;
  return rows.flatMap((row): OfficialUpcomingRow[] => {
    if (!matches.has(row)) return [{kind: "event", row}];
    if (added) return [];
    added = true;
    return [{kind: "opas", rows: sorted}];
  });
}
