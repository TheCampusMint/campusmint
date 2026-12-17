"use client";

import { useEffect, useState } from "react";
import { useCampusPreview } from "@/components/developer/CampusPreviewContext";
import { usePublicListingSaves } from "@/hooks/usePublicListingSaves";

type PublicClub = { id: string; name: string; handle: string; visibility: "public"; summary?: string };

export function SavedPublicListings({ owner }: { owner: string }) {
  const readOnly = useCampusPreview();
  const { events, clubs, toggleEvent } = usePublicListingSaves(readOnly ? "" : owner);
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<PublicClub[]>([]);
  const [notice, setNotice] = useState("");
  const clubIDs = clubs.join(":");
  useEffect(() => {
    if (!open || !clubIDs || readOnly) return;
    const controller = new AbortController();
    const saved = new Set(clubs);
    fetch("/api/clubs", { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : { clubs: [] })
      .then(payload => {
        if (controller.signal.aborted) return;
        const rows: PublicClub[] = Array.isArray(payload.clubs) ? payload.clubs.filter((club: PublicClub) =>
          club?.visibility === "public" && typeof club.name === "string" && saved.has(club.id) && /^[a-z\d-]{2,64}$/i.test(club.handle)) : [];
        setAvailable(rows);
      }).catch(() => { if (!controller.signal.aborted) setAvailable([]); });
    return () => controller.abort();
    // clubIDs changes whenever the set of browser-local saves changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubIDs, open, readOnly, owner]);
  if (readOnly || (!events.length && !clubs.length)) return null;
  function savedEvents(kind: "event" | "club-event") {
    return events.filter(item => item.kind === kind).map(item => {
      const url = new URL(item.url);
      const internal = url.origin === "https://www.thecampusmint.com" && url.pathname.startsWith("/share/event/") && !url.search && !url.hash;
      return <li key={item.id} className="rounded-xl border border-[var(--app-border)] p-3">
        <details>
          <summary className="cursor-pointer font-semibold">{item.title}</summary>
          {item.when && <p className="mt-2 text-xs text-[var(--app-text-secondary)]">{item.when}</p>}
          {item.summary && <p className="mt-1 text-sm">{item.summary}</p>}
          {internal && <a className="mt-2 inline-block text-sm underline" href={url.pathname}>Open Campus Mint listing</a>}
        </details>
        <button type="button" className="min-h-11 text-xs underline" onClick={() => setNotice(toggleEvent(item) ? "Removed saved listing." : "Couldn’t remove the listing.")}>Remove<span className="sr-only"> {item.title}</span></button>
      </li>;
    });
  }
  return <details className="mb-4 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-bold">Saved listings <span className="text-xs text-[var(--app-text-secondary)]"> · On this device</span></summary>
    <p role="status" className="sr-only">{notice}</p>
    {events.some(item => item.kind === "event") && <section className="mt-3"><h3 className="mb-2 text-sm font-bold">Events</h3><ul className="space-y-2">{savedEvents("event")}</ul></section>}
    {(events.some(item => item.kind === "club-event") || clubs.length > 0) && <section className="mt-3"><h3 className="mb-2 text-sm font-bold">Clubs</h3><ul className="space-y-2">
      {savedEvents("club-event")}
      {available.filter(club => clubs.includes(club.id)).map(club => <li key={"club:" + club.id}><a className="inline-block min-h-11 text-sm underline" href={"/clubs/" + encodeURIComponent(club.handle)}>{club.name}</a></li>)}
    </ul></section>}
  </details>;
}
