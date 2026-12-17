"use client";
import { useEffect, useMemo, useState } from "react";
import { useCampusPreview } from "@/components/developer/CampusPreviewContext";
import { usePublicListingSaves } from "@/hooks/usePublicListingSaves";
import { publicEventShare, sharedEventText } from "@/lib/events/publicEventShare";
import { PublicEventActions } from "@/components/events/PublicEventActions";
import type { Event } from "@/types/event";
import type { Mint } from "@/types/mint";
import { isUpcomingDiscoverableEvent } from "@/lib/events/systemEventIngestion";

import { weatherChoices, type CampusWeather, type VenueChoice } from "@/lib/discovery/weatherChoices";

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

export function OfficialUpcomingEvents({ events, visibleMintz, now, campus, owner }: {
  events: readonly Event[];
  visibleMintz: readonly Mint[];
  now: number;
  campus: string | null;
  owner: string;
}) {
  const readOnly = useCampusPreview();
  const saves = usePublicListingSaves(readOnly ? "" : owner);
  const [saveNotice, setSaveNotice] = useState("");
  const [limit, setLimit] = useState(batchSize);
  const [choice, setChoice] = useState<VenueChoice>("auto");
  const [reading, setReading] = useState<{ campus: string; weather: CampusWeather | null }>();
  useEffect(() => {
    if (!campus || choice !== "auto") return;
    const controller = new AbortController();
    const load = () => {
      if (document.hidden) return;
      fetch(`/api/discovery/weather?campus=${encodeURIComponent(campus)}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() : { weather: null })
        .then(({ weather }) => { if (!controller.signal.aborted) setReading({ campus, weather }); })
        .catch(() => { if (!controller.signal.aborted) setReading({ campus, weather: null }); });
    };
    load();
    const timer = window.setInterval(load, 600_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [campus, choice]);
  const forecast = reading?.campus === campus && reading.weather && now < reading.weather.validUntil ? reading.weather.preference : null;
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
    const preference = choice === "auto" ? forecast : choice;
    const score = ({ event }: { event: Event }) => {
      if (preference !== "indoor" && preference !== "outdoor") return 0;
      // Current hourly weather is a hint only for listings starting soon at that campus.
      const starts = Date.parse(event.eventStartAt);
      if (choice === "auto" && (event.campus !== campus || starts < now || !reading?.weather || starts >= reading.weather.validUntil)) return 0;
      return Number(event.venueSetting === preference);
    };
    return rows.sort((a, b) => score(b) - score(a) || Date.parse(a.event.eventStartAt) - Date.parse(b.event.eventStartAt) || a.event.id.localeCompare(b.event.id));
  }, [events, visibleMintz, now, campus, choice, forecast, reading]);

  if (!upcoming.length) return null;
  return <>
  <p role="status" className="sr-only">{saveNotice}</p>
  {upcoming.length > 0 && <details className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
    <summary className="cursor-pointer rounded px-1 py-2 font-black text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2">
      Upcoming near campus <span className="ml-1 text-sm font-medium text-[var(--app-text-secondary)]">({upcoming.length} verified)</span>
    </summary>
    <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--app-text-primary)]">
      Event setting
      <select value={choice} onChange={event => setChoice(event.target.value as VenueChoice)} className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2">
        {weatherChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {choice === "auto" && <p className="mt-1 text-xs text-[var(--app-text-secondary)]">{forecast ? `Campus forecast suggests ${forecast === "indoor" ? "indoor" : "outdoor"} events starting soon.` : "Campus weather unavailable; keeping the usual order."}</p>}
    <ul className="mt-3 grid list-none gap-3 sm:grid-cols-2">
      {upcoming.slice(0, limit).map(({ event, href }) =>
        <li key={event.id} className="min-w-0 break-words rounded-xl border border-[var(--app-border)] p-3">
          <article>
            <h3 className="font-black text-[var(--app-text-primary)]">{event.title}</h3>
            {(event.organizerKind === "club" || event.category === "Clubs") && <span className="cm-context-club rounded-full px-2 py-0.5 text-xs font-semibold">Club</span>}
            {event.eventEndAt && Date.parse(event.eventStartAt) <= now && now < Date.parse(event.eventEndAt) && <span className="rounded-full bg-[var(--app-urgent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--app-urgent)]">Happening now</span>}
            <p className="mt-1 text-sm text-[var(--app-text-secondary)]"><time dateTime={event.eventStartAt}>{eventTime(event)}</time>{event.location ? ` · ${event.location}` : ""}</p>
            <a href={href} className="mt-2 inline-block text-sm font-bold text-[var(--app-text-primary)] underline underline-offset-2">
              {event.source?.sourceTitle || "Official listing"}<span className="sr-only">: {event.title}</span>
            </a>
            <PublicEventActions event={event} />
            {!readOnly && <button className="min-h-11 px-2 text-sm font-semibold underline" type="button" aria-pressed={saves.events.some(item => item.id === event.id)} onClick={() => {
              const payload = publicEventShare(event);
              if (!payload) return;
              const saved = saves.events.some(item => item.id === event.id);
              const kind = event.organizerKind === "club" || event.category === "Clubs" ? "club-event" : "event";
              setSaveNotice(saves.toggleEvent({ id: event.id, kind, title: payload.title, when: eventTime(event), summary: sharedEventText([event.address ?? event.location, event.description].filter(Boolean).join(" · "),180), url: payload.url }) ? (saved ? "Event removed." : "Event saved on this device.") : "Couldn’t save the event on this device.");
            }}>{saves.events.some(item => item.id === event.id) ? "Saved on this device" : "Save on this device"}<span className="sr-only">: {event.title}</span></button>}
          </article>
        </li>)}
    </ul>
    {limit < upcoming.length && <button type="button" onClick={() => setLimit((count) => count + batchSize)}
      className="mt-3 rounded-full border border-[var(--app-border)] px-4 py-2 text-sm font-bold text-[var(--app-text-primary)]">
      Show {Math.min(batchSize, upcoming.length - limit)} more events
    </button>}
  </details>}
  </>;
}
