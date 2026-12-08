import type { UniversityId } from "../../data/universities.ts";

export const WEB_FEED_PAGE_SIZE = 20;
export const WEB_FEED_MAX_SCANS = 8;
export const WEB_FEED_WAKE_AHEAD = 10;
export const WEB_FEED_ACTIVE_CAP = 40;
export const WEB_FEED_PREFETCH_REMAINING = 5;

export type FeedRegion = { country: string; state: string };
const statesByCampus: Record<string, string> = {
  tamu: "TX", blinn: "TX", texas: "TX", lsu: "LA", alabama: "AL", oregon: "OR",
  harvard: "MA", michigan: "MI", miami: "FL", ucla: "CA", stanford: "CA", usc: "CA",
  washington: "WA", "ohio-state": "OH", "penn-state": "PA", duke: "NC", uconn: "CT",
  wisconsin: "WI", mines: "CO", williams: "MA",
};
export function configuredFeedRegion(id: string | UniversityId | null | undefined): FeedRegion | null {
  if (!id || !Object.hasOwn(statesByCampus,id)) return null;
  return { state: statesByCampus[id], country: "US" };
}
export function nextBoundary(origin: FeedRegion | null, current: FeedRegion | null, seen: ReadonlySet<string>) {
  if (!origin || !current) return null;
  if (origin.country !== current.country) return seen.has("country") ? null : "country";
  if (origin.state !== current.state) return seen.has("state") ? null : "state";
  return null;
}
export function activeFeedWindow(center: number, total: number) {
  const anchor = Math.max(0, Math.min(center, total - 1));
  const start = Math.max(0, anchor - WEB_FEED_WAKE_AHEAD);
  return { start, end: Math.min(total, start + Math.min(WEB_FEED_ACTIVE_CAP, WEB_FEED_WAKE_AHEAD * 2 + 1)) };
}
export function shouldRequestFeedPage(center: number, total: number, cursor: string | null, scans: number) {
  return Boolean(cursor) && scans < WEB_FEED_MAX_SCANS && total - 1 - center < WEB_FEED_PREFETCH_REMAINING;
}
export function mergeFeedPage<T>(existing: T[], incoming: T[], idOf: (item: T) => string) {
  const ids = new Set(existing.map(idOf));
  return [...existing, ...incoming.filter(item => {
    const id = idOf(item);
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  })];
}

export function growRadius<T>(items: T[], distanceFor: (item: T) => number | null) {
  const rings = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
  function ring(distance: number | null) {
    if (distance === null || !Number.isFinite(distance)) return rings.length + 1;
    const index = rings.findIndex(radius => distance <= radius);
    return index < 0 ? rings.length : index;
  }
  return items.map(item => ({ item, ring: ring(distanceFor(item)) })).sort((a, b) => a.ring - b.ring).map(row => row.item);
}
