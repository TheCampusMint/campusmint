"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useCampusPreview } from "@/components/developer/CampusPreviewContext";
import { usePublicListingSaves } from "@/hooks/usePublicListingSaves";
import { eventHTTPS, publicEventShare, sharedEventText } from "@/lib/events/publicEventShare";
import { PublicEventActions } from "@/components/events/PublicEventActions";
import type { Event } from "@/types/event";
import type { Mint } from "@/types/mint";
import { groupOfficialUpcomingEvents, type OfficialEventRow } from "@/lib/events/officialGrouping";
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
  const [activeID, setActiveID] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<{key: string; title: string} | null>(null);
  const headingID = useId();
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

  const cards = useMemo(() => groupOfficialUpcomingEvents(upcoming), [upcoming]);
  if (!upcoming.length) return null;
  const group = openGroup ? cards.find(item => item.kind === "group" && item.key === openGroup.key) : undefined;
  const groupRows = group?.kind === "group" ? group.rows : [];
  const active = upcoming.find(({ event }) => event.id === activeID);
  const saved = active ? saves.events.some(item => item.id === active.event.id) : false;
  const canSave = !readOnly && Boolean(owner) && Boolean(active && publicEventShare(active.event));

  function toggleSave(event: Event) {
    if (!canSave) return;
    const payload = publicEventShare(event);
    if (!payload) return;
    const kind = event.organizerKind === "club" || event.category === "Clubs" ? "club-event" : "event";
    setSaveNotice(saves.toggleEvent({ id: event.id, kind, title: payload.title, when: eventTime(event),
      summary: sharedEventText([event.address ?? event.location, event.description].filter(Boolean).join(" · "), 180),
      url: payload.url,
    }) ? (saved ? "Event removed." : "Event saved on this device.") : "Couldn’t save the event on this device.");
  }

  return <section aria-labelledby={headingID} className="mx-auto w-full max-w-xl space-y-3">
    <header className="px-1">
      <h2 id={headingID} className="text-lg font-black text-[var(--app-text-primary)]">Upcoming near campus</h2>
    </header>
    <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--app-text-primary)]">
      Event setting
      <select value={choice} onChange={event => setChoice(event.target.value as VenueChoice)} className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] p-2">
        {weatherChoices.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {choice === "auto" && <p className="mt-1 text-xs text-[var(--app-text-secondary)]">{forecast ? `Campus forecast suggests ${forecast === "indoor" ? "indoor" : "outdoor"} events starting soon.` : "Campus weather unavailable; keeping the usual order."}</p>}
    <ul className="space-y-3">
      {cards.slice(0, limit).map(item => {
        if (item.kind === "group") {
          const next = item.rows[0];
          return <li key={item.key}>
            <article className="relative overflow-hidden rounded-3xl border border-[var(--app-border)] bg-[var(--app-surface)]">
              <EventPicture event={next.event} href={next.href} />
              <div className="space-y-1 p-4">
                <h3 className="text-xl font-black text-[var(--app-text-primary)]">{item.title}</h3>
                <p className="text-sm text-[var(--app-text-secondary)]">{item.rows.length} upcoming listings</p>
              </div>
              <button type="button" onClick={() => { setActiveID(null); setOpenGroup({key: item.key, title: item.title}); }}
                className="absolute inset-0 rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-[-4px]"
                aria-haspopup="dialog" aria-label={`${item.title}, ${item.rows.length} upcoming listings`} />
            </article>
          </li>;
        }
        const { event, href } = item.row;
        return <li key={event.id}>
          <article className="relative overflow-hidden rounded-3xl border border-[var(--app-border)] bg-[var(--app-surface)]">
            <EventPicture event={event} href={href} />
            <div className="space-y-2 break-words p-4">
              <EventTags event={event} now={now} />
              <h3 className="text-[clamp(1.2rem,4vw,1.65rem)] font-black leading-tight text-[var(--app-text-primary)]">{event.title}</h3>
              <EventWhenAndWhere event={event} />
              {event.description && <p className="line-clamp-2 text-sm font-medium leading-relaxed text-[var(--app-text-secondary)]">{sharedEventText(event.description, 240)}</p>}
            </div>
            <button type="button" onClick={() => { setSaveNotice(""); setActiveID(event.id); }}
              className="absolute inset-0 rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-[-4px]"
              aria-label={`Event details: ${event.title}`} aria-haspopup="dialog" />
          </article>
        </li>;
      })}
    </ul>
    {limit < cards.length && <button type="button" onClick={() => setLimit(count => count + batchSize)}
      className="min-h-11 rounded-full border border-[var(--app-border)] px-4 text-sm font-bold text-[var(--app-text-primary)]">
      Show {Math.min(batchSize, cards.length - limit)} more listings
    </button>}
    {openGroup && <GroupedEventSheet groupTitle={openGroup.title} rows={groupRows} active={active} now={now}
      close={() => { setActiveID(null); setOpenGroup(null); }} onChoose={id => { setSaveNotice(""); setActiveID(id); }}
      back={() => setActiveID(null)} save={active && canSave ? () => toggleSave(active.event) : undefined}
      saved={saved} saveNotice={saveNotice} />}
    {!openGroup && active && <OfficialEventSheet key={active.event.id} {...active} now={now}
      close={() => setActiveID(null)} save={canSave ? () => toggleSave(active.event) : undefined} saved={saved} saveNotice={saveNotice} />}
  </section>;
}

function EventPicture({ event, href }: { event: Event; href: string }) {
  const [failed, setFailed] = useState<string>();
  const image = event.source?.imageDisplayPermitted === true ? eventHTTPS(event.source.officialImageUrl) : null;
  // No proxying, generated substitute or signed/redirector-like URL. Only the
  // explicitly approved image on the verified listing's own host is displayed.
  if (!image || image === failed || new URL(image).host !== new URL(href).host || new URL(image).search || new URL(image).hash) return null;
  return <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={() => setFailed(image)} className="aspect-[16/10] w-full object-cover" />;
}

function EventTags({ event, now }: { event: Event; now: number }) {
  const club = event.organizerKind === "club" || event.category === "Clubs";
  const happening = event.eventEndAt && Date.parse(event.eventStartAt) <= now && now < Date.parse(event.eventEndAt);
  if (!club && !happening) return null;
  return <div className="flex flex-wrap gap-2">
    {club && <span className="cm-context-club rounded-full px-2.5 py-1 text-xs font-semibold">Club</span>}
    {happening && <span className="rounded-full bg-[var(--app-urgent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--app-urgent)]">Happening now</span>}
  </div>;
}

function EventWhenAndWhere({ event }: { event: Event }) {
  const location = sharedEventText(event.location, 180);
  const address = sharedEventText(event.address, 180);
  return <p className="text-sm leading-relaxed text-[var(--app-text-secondary)]">
    <time dateTime={event.eventStartAt}>{eventTime(event)}</time>
    {location && <> · {location}</>}
    {address && location.toLowerCase() !== address.toLowerCase() && <><br />{address}</>}
  </p>;
}

function OfficialEventSheet({ event, href, now, close, save, saved, saveNotice }: {
  event: Event; href: string; now: number; close: () => void; save?: () => void; saved: boolean; saveNotice: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingID = useId();
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    heading.current?.focus({ preventScroll: true });
  }, []);
  return <dialog ref={dialog} aria-labelledby={headingID} onClose={close}
    className="fixed inset-x-0 bottom-0 top-auto m-auto mb-0 max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-[var(--app-border)] bg-[var(--app-surface)] p-0 text-[var(--app-text-primary)] backdrop:bg-black/55">
    <div className="sticky top-0 z-10 flex justify-end bg-[var(--app-surface)] px-3 pt-1">
      <button type="button" onClick={() => dialog.current?.close()} aria-label="Close event details"
        className="min-h-11 min-w-11 rounded-full px-3 text-xl focus-visible:outline-2">×</button>
    </div>
    <OfficialEventSheetBody event={event} href={href} now={now} headingID={headingID} heading={heading}
      save={save} saved={saved} saveNotice={saveNotice} />
  </dialog>;
}


function GroupedEventSheet({groupTitle, rows, active, close, onChoose, back, now, save, saved, saveNotice}: {
  groupTitle: string; rows: OfficialEventRow[]; active?: OfficialEventRow; close: () => void; onChoose: (id: string) => void;
  back: () => void; now: number; save?: () => void; saved: boolean; saveNotice: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleID = useId();
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);
  useEffect(() => {
    const node = dialog.current;
    if (node) node.scrollTop = 0;
    heading.current?.focus({preventScroll: true});
  }, [active?.event.id]);
  return <dialog ref={dialog} aria-labelledby={titleID} onClose={close}
    className="fixed inset-x-0 bottom-0 top-auto m-auto mb-0 max-h-[85dvh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl border border-[var(--app-border)] bg-[var(--app-surface)] p-0 text-[var(--app-text-primary)] backdrop:bg-black/55">
    <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--app-surface)] px-3 pt-1">
      {active ? <button type="button" onClick={back} className="min-h-11 px-2 text-sm font-bold underline">Back to {groupTitle}</button> : <span />}
      <button type="button" onClick={() => dialog.current?.close()} aria-label={`Close ${groupTitle}`}
        className="min-h-11 min-w-11 rounded-full px-3 text-xl focus-visible:outline-2">×</button>
    </div>
    {active ? <OfficialEventSheetBody {...active} now={now} headingID={titleID} heading={heading}
      save={save} saved={saved} saveNotice={saveNotice} /> : <div className="space-y-3 p-4 pb-8">
      <h2 id={titleID} tabIndex={-1} ref={heading} className="text-2xl font-black">{groupTitle}</h2>
      <p className="text-sm text-[var(--app-text-secondary)]">{rows.length ? "Choose a listing to see its details." : "No upcoming listings remain in this group."}</p>
      <ul className="space-y-2">
        {rows.map(({event}) => <li key={event.id}>
          <button type="button" onClick={() => onChoose(event.id)} className="min-h-11 w-full rounded-2xl border border-[var(--app-border)] px-3 py-3 text-left focus-visible:outline-2">
            <span className="block font-bold">{event.title}</span>
            <span className="block text-sm text-[var(--app-text-secondary)]">{eventTime(event)}{event.location ? ` · ${event.location}` : ""}</span>
          </button>
        </li>)}
      </ul>
    </div>}
  </dialog>;
}

function OfficialEventSheetBody({event, href, now, headingID, heading, save, saved, saveNotice}: {
  event: Event; href: string; now: number; headingID: string; heading: React.RefObject<HTMLHeadingElement | null>;
  save?: () => void; saved: boolean; saveNotice: string;
}) {
  return <>
    <EventPicture event={event} href={href} />
    <div className="space-y-4 break-words p-5 pb-8">
      <EventTags event={event} now={now} />
      <h2 id={headingID} tabIndex={-1} ref={heading} className="text-2xl font-black leading-tight">{event.title}</h2>
      <EventWhenAndWhere event={event} />
      {event.description && <p className="text-base leading-relaxed">{sharedEventText(event.description, 6000)}</p>}
      <PublicEventActions event={event} />
      {save && <button type="button" aria-pressed={saved} aria-label={saved ? "Remove saved event" : "Save event"} onClick={save}
        className="flex min-h-11 items-center gap-2 rounded-full border border-[var(--app-border)] px-4 font-semibold">
        <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
      </button>}
      <p role="status" className="sr-only">{saveNotice}</p>
      <a href={href} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        {event.source?.sourceTitle ? `Original listing: ${event.source.sourceTitle}` : "Original listing"}
      </a>
    </div>
  </>;
}
