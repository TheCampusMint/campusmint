import type { Event } from "../../types/event.ts";

export const sharedEventText = (value: string | null | undefined, max: number) => (value ?? "").slice(0, max * 2)
  .replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
export function eventHTTPS(raw?: string | null) {
  if (!raw || raw.length > 2048) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url.href : null;
  } catch { return null; }
}
export function directionsForEvent(event: Pick<Event, "latitude" | "longitude" | "address">) {
  const {latitude, longitude} = event;
  const coords = typeof latitude === "number" && typeof longitude === "number" &&
    Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0) ? `${latitude},${longitude}` : null;
  const destination = coords ?? sharedEventText(event.address, 180);
  if (!destination) return null;
  return {
    apple: `https://maps.apple.com/?${new URLSearchParams({daddr: destination})}`,
    google: `https://www.google.com/maps/dir/?${new URLSearchParams({api: "1", destination})}`,
  };
}
export function formatSharedEventTime(startsAt?: string, timeZone?: string) {
  const starts = new Date(startsAt ?? "");
  let when = "";
  if (Number.isFinite(starts.getTime())) {
    try { when = new Intl.DateTimeFormat("en-US", {dateStyle: "medium", timeStyle: "short", timeZone: timeZone ?? "UTC"}).format(starts); }
    catch { /* Do not silently invent the event time zone. */ }
  }
  return when;
}
export function publicEventShare(event: Event) {
  const source = event.source;
  const url = eventHTTPS(source?.sourceUrl);
  if (!url || !source?.verifiedAt || event.sourceTrust !== "verified_source" || !event.systemGenerated) return null;
  const title = sharedEventText(event.title, 100);
  if (!title) return null;
  const when = formatSharedEventTime(event.eventStartAt, event.timeZone);
  const location = sharedEventText(event.location, 100);
  const address = sharedEventText(event.address, 160);
  const where = [location, address && address.toLowerCase() !== location.toLowerCase() ? address : ""].filter(Boolean).join(" · ");
  const summary = sharedEventText(event.description, 180);
  const directions = directionsForEvent(event)?.google;
  const shareURL = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(event.id)
    ? `https://www.thecampusmint.com/share/event/${event.id}` : url;
  return { title, url: shareURL, text: [title, when, where, summary, directions ? `Directions: ${directions}` : null].filter(Boolean).join("\n") };
}
