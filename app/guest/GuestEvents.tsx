"use client";
import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { publicEventCalendar } from "@/lib/events/publicEventCalendar";
import { sharePublicItem } from "@/lib/sharing/share";
import type { PublicGuestEvent } from "@/lib/events/guestFeed";
import { directionsForEvent, formatSharedEventTime } from "@/lib/events/publicEventShare";

function milesFrom(viewer: { latitude: number; longitude: number } | null, event: PublicGuestEvent) {
  if (!viewer || event.latitude === null || event.longitude === null) return null;
  const radians = Math.PI / 180;
  const dLat = (event.latitude - viewer.latitude) * radians;
  const dLon = (event.longitude - viewer.longitude) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(viewer.latitude * radians) * Math.cos(event.latitude * radians) * Math.sin(dLon / 2) ** 2;
  return 3958.76 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}

export function GuestEvents() {
  const [attempt, tryAgain] = useState(0);
  const [lessMotion, setLessMotion] = useState(false);
  const reduceMotion = useReducedMotion(lessMotion);
  const [shareNotice, setShareNotice] = useState("");
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationState, setLocationState] = useState<"request" | "working" | "unavailable">("request");
  function locate() {
    if (!navigator.geolocation) { setLocationState("unavailable"); return; }
    setLocationState("working");
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) { setLocationState("unavailable"); return; }
      // Kept in this page's memory, never sent to the feed server or stored.
      setPoint({ latitude: Math.round(coords.latitude * 1000) / 1000, longitude: Math.round(coords.longitude * 1000) / 1000 });
    }, () => setLocationState("unavailable"), { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 });
  }

  const [state, set] = useState<{ events: PublicGuestEvent[] | null; error: boolean }>({ events: null, error: false });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/guest/feed?campus=tamu", { credentials: "omit", signal: controller.signal, cache: "no-store" })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(data => { if (!controller.signal.aborted) set({ events: Array.isArray(data.events) ? data.events : [], error: false }); })
      .catch(() => { if (!controller.signal.aborted) set({ events: null, error: true }); });
    return () => controller.abort();
  }, [attempt]);
  if (state.error) return <p role="status">Public events couldn’t load. <button type="button" className="min-h-11 underline" onClick={() => { set({events: null, error: false}); tryAgain(n => n + 1); }}>Try again</button></p>;
  if (!state.events) return <p role="status">Loading public events…</p>;
  if (!state.events.length) return <p>No upcoming public listings in College Station right now.</p>;
  const displayed = state.events.map(event => ({ event, distance: milesFrom(point, event) }));
  displayed.sort((left, right) => {
    const local = Number(right.event.sourceScope === "local") - Number(left.event.sourceScope === "local");
    return local || (point ? (left.distance ?? Infinity) - (right.distance ?? Infinity) : 0);
  });
  return <div data-reduced-motion={reduceMotion} className="cm-themed-portal">
  <details className="mb-3 w-fit rounded-2xl bg-[var(--app-surface)] px-3 text-sm">
    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Settings</summary>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={lessMotion} onChange={event => setLessMotion(event.target.checked)} /> Reduce motion</label>
  </details>
  <p role="status" className="text-sm">{shareNotice}</p>
  {!point && locationState !== "unavailable" && <button type="button" className="mb-3 min-h-11 rounded-full border border-[var(--app-border)] px-4 text-sm font-semibold" disabled={locationState === "working"} onClick={locate}>
    {locationState === "working" ? "Finding location…" : "Show distance from me"}
  </button>}
  <ul className="list-none space-y-3">
    {displayed.map(({event, distance}) => {
      const directions = directionsForEvent(event);
      const calendar = publicEventCalendar(event);
      return <li key={event.id} className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4">
        <article className="space-y-2">
          <h2 className="text-lg font-bold">{event.title}</h2>
          <p className="text-sm"><time dateTime={event.startsAt}>{formatSharedEventTime(event.startsAt, event.timeZone)}</time>{event.location && ` · ${event.location}`}</p>
          {event.description && <p className="text-sm">{event.description}</p>}
          {distance !== null && <p className="text-xs text-[var(--app-text-secondary)]">{distance < .5 ? "<1" : Math.round(distance)} mi from you</p>}
          <div className="flex flex-wrap gap-3 text-sm underline">
            <a className="py-2" href={event.sourceUrl} rel="noreferrer">Official listing<span className="sr-only">: {event.title}</span></a>
            <button className="min-h-11 underline" type="button" onClick={async () => setShareNotice(await sharePublicItem(event.title, event.sourceScope === "local" ? event.sourceUrl : `/share/event/${encodeURIComponent(event.id)}`))}>Share<span className="sr-only"> {event.title}</span></button>
            {calendar && <a className="py-2" download="campusmint-event.ics" href={`data:text/calendar;charset=utf-8,${encodeURIComponent(calendar)}`}>Calendar<span className="sr-only">: {event.title}</span></a>}
            {directions && <a className="py-2" href={directions.google} rel="noreferrer">Directions<span className="sr-only"> to {event.title}</span></a>}
          </div>
        </article>
      </li>;
    })}
  </ul>
  <nav aria-label="Guest feed" className="pointer-events-none fixed inset-x-0 bottom-[max(.6rem,env(safe-area-inset-bottom))] z-20 flex justify-center">
    <button type="button" aria-label="Feed" onClick={() => window.scrollTo({top: 0, behavior: reduceMotion ? "instant" : "smooth"})}
      className="pointer-events-auto grid size-12 place-items-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-accent)] shadow-lg">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M20 4c-8-.5-14 2.9-14 9.3 0 3.6 2.8 6.1 6.2 5.6C18 18.2 21 11.6 20 4Z"/><path d="M5 21c2.6-5.2 6.7-9.3 11.4-12.3" strokeLinecap="round"/>
      </svg>
    </button>
  </nav>
  </div>;
}
