"use client";
import { useMemo, useSyncExternalStore } from "react";
import { eventHTTPS, sharedEventText } from "@/lib/events/publicEventShare";

type EventSnapshot = { id: string; title: string; summary: string; when: string; url: string; kind: "event" | "club-event" };
const changed = "campusmint-listing-saves";
const safeId = /^[a-z\d:_-]{1,128}$/i;
const empty = '{"events":[],"clubs":[]}';
type Snapshot = { events: EventSnapshot[]; clubs: string[] };

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changed, callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener(changed, callback); };
}

export function usePublicListingSaves(owner: string) {
  const key = owner && safeId.test(owner) ? `campusmint:public-listing-saves:v1:${owner}` : "";
  function read() {
    try { return key ? window.localStorage.getItem(key) ?? empty : empty; } catch { return empty; }
  }
  const value = useSyncExternalStore(subscribe, read, () => empty);
  function decode(raw: string): Snapshot {
    if (raw.length > 146_000) return {events: [], clubs: []};
    try {
      const parsed = JSON.parse(raw) as Partial<Snapshot>;
      const events = Array.isArray(parsed.events) ? parsed.events.slice(0, 40).flatMap(event => {
        if (!event || typeof event.id !== "string" || !safeId.test(event.id) || typeof event.title !== "string") return [];
        const url = eventHTTPS(event.url);
        if (!url) return [];
        return [{ id: event.id, title: sharedEventText(event.title,100), summary: sharedEventText(typeof event.summary === "string" ? event.summary : "",180),
          when: sharedEventText(typeof event.when === "string" ? event.when : "",100), url, kind: event.kind === "club-event" ? "club-event" as const : "event" as const }];
      }) : [];
      const clubs = Array.isArray(parsed.clubs) ? parsed.clubs.slice(0, 40).filter(id => typeof id === "string" && safeId.test(id)) : [];
      return {events, clubs};
    } catch { return {events: [], clubs: []}; }
  }
  const snapshot = useMemo(() => decode(value), [value]);
  function write(next: Snapshot) {
    if (!key) return false;
    try { window.localStorage.setItem(key, JSON.stringify(next)); window.dispatchEvent(new Event(changed)); return true; }
    catch { return false; }
  }
  return { ...snapshot,
    toggleEvent(event: EventSnapshot) {
      if (!safeId.test(event.id) || !eventHTTPS(event.url)) return false;
      const latest = decode(read()); const existing = latest.events.some(item => item.id === event.id);
      return write({...latest, events: existing ? latest.events.filter(item => item.id !== event.id) : [event, ...latest.events].slice(0,40)});
    },
    togglePublicClub(id: string) {
      if (!safeId.test(id)) return false;
      const latest = decode(read());
      return write({...latest, clubs: latest.clubs.includes(id) ? latest.clubs.filter(item => item !== id) : [id, ...latest.clubs].slice(0,40)});
    },
  };
}
