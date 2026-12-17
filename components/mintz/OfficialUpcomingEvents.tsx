"use client";
import { useMemo, useState } from "react";
import type { Event } from "@/types/event";
import type { Mint } from "@/types/mint";
import { isUpcomingDiscoverableEvent } from "@/lib/events/systemEventIngestion";

const batchSize = 20;

function verifiedLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function eventTime(event: Event) {
  const date = new Date(event.eventStartAt);
  if (!Number.isFinite(date.getTime())) return "";
  const options = { dateStyle: "medium", timeStyle: "short" } as const;
  try {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: event.timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(date) + " UTC";
  }
}

export function OfficialUpcomingEvents({ events, visibleMintz, now }: {
  events: readonly Event[];
  visibleMintz: readonly Mint[];
  now: number;
}) {
  const [limit, setLimit] = useState(batchSize);
  const upcoming = useMemo(() => {
    const represented = new Set(visibleMintz.map(mint => mint.eventData?.eventId));
    const seen = new Set<string>();
    const rows: Array<{ event: Event; href: string }> = [];
    for (const event of events) {
      if (event.sourceTrust !== "verified_source" || !event.systemGenerated || !event.source?.verifiedAt ||
          represented.has(event.id) || seen.has(event.id) || event.status === "completed" ||
          !Number.isFinite(Date.parse(event.eventStartAt)) || !isUpcomingDiscoverableEvent(event, now)) continue;
      const href = verifiedLink(event.source.sourceUrl);
      if (!href) continue;
      seen.add(event.id);
      rows.push({ event, href });
    }
    return rows.sort((a, b) => Date.parse(a.event.eventStartAt) - Date.parse(b.event.eventStartAt) || a.event.id.localeCompare(b.event.id));
  }, [events, visibleMintz, now]);

  if (!upcoming.length) return null;

  return <details className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
    <summary className="cursor-pointer rounded px-1 py-2 font-black text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2">
      Upcoming near campus <span className="ml-1 text-sm font-medium text-[var(--app-text-secondary)]">({upcoming.length} verified)</span>
    </summary>
    <ul className="mt-3 grid list-none gap-3 sm:grid-cols-2">
      {upcoming.slice(0, limit).map(({ event, href }) =>
        <li key={event.id} className="min-w-0 break-words rounded-xl border border-[var(--app-border)] p-3">
          <article>
            <h3 className="font-black text-[var(--app-text-primary)]">{event.title}</h3>
            <p className="mt-1 text-sm text-[var(--app-text-secondary)]"><time dateTime={event.eventStartAt}>{eventTime(event)}</time>{event.location ? ` · ${event.location}` : ""}</p>
            <a href={href} className="mt-2 inline-block text-sm font-bold text-[var(--app-text-primary)] underline underline-offset-2">
              {event.source?.sourceTitle || "Official listing"}<span className="sr-only">: {event.title}</span>
            </a>
          </article>
        </li>)}
    </ul>
    {limit < upcoming.length && <button type="button" onClick={() => setLimit((count) => count + batchSize)}
      className="mt-3 rounded-full border border-[var(--app-border)] px-4 py-2 text-sm font-bold text-[var(--app-text-primary)]">
      Show {Math.min(batchSize, upcoming.length - limit)} more events
    </button>}
  </details>;
}
