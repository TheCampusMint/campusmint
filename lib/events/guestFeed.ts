import { brazosCuratedOrigin, curatedLocalEvents } from "../discovery/curatedLocalEvents.ts";
import { classifyStoredCampusListing, isTexasAmCalendarListing } from "./listingQuality.ts";
import { eventHTTPS, sharedEventText } from "./publicEventShare.ts";
export const guestCampus = "tamu";
export const guestEventLimit = 30;
const audiences = ["public", "open to the public", "general public", "everyone", "campus community"];
export const guestDatabaseAudiences = ["Public", "Open to the public", "General public", "Everyone", "Campus community", ...audiences];
type GuestRow = Record<string, unknown>;
const string = (value: unknown) => typeof value === "string" ? value : undefined;
const date = (value: unknown) => {
  if (typeof value !== "string") return null;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : null;
};
const coordinate = (value: unknown, maximum: number) => {
  if ((typeof value !== "number" && typeof value !== "string") || !String(value).trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= maximum ? n : null;
};

export function publicGuestEvent(row: GuestRow, now: number) {
  // Match the published official calendar policy, not merely any row with a public-looking URL.
  if (row.campus_id !== guestCampus || row.source_kind !== "university" ||
      row.is_campus_mint_system_post !== true || !date(row.verified_at) ||
      row.author_user_id !== null || row.author_brand_id !== null ||
      (row.status !== "scheduled" && row.status !== "updated") ||
      !audiences.includes(string(row.audience)?.trim().toLowerCase() ?? "") ||
      !isTexasAmCalendarListing(row)) return null;
  const sourceUrl = eventHTTPS(string(row.source_url));
  if (!sourceUrl) return null;
  const source = new URL(sourceUrl);
  const pathAllowed = source.hostname === "calendar.tamu.edu"
    ? /^\/(?:live\/events|[a-z\d_-]+\/event)\/\d+(?:[-/]|$)/i.test(source.pathname)
    : /^\/event\/[a-z\d][a-z\d_-]{0,180}\/?$/i.test(source.pathname);
  if (!pathAllowed || source.search || source.hash) return null;
  const quality = classifyStoredCampusListing(row);
  const id = string(row.id);
  const title = sharedEventText(string(row.title), 120);
  const startsAt = date(row.starts_at);
  const endsAt = date(row.ends_at);
  if (!id || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) || !title || !startsAt ||
      !Number.isFinite(now) || Date.parse(endsAt ?? startsAt) <= now || quality.decision !== "publish") return null;
  const lat = coordinate(row.latitude, 90), lng = coordinate(row.longitude, 180);
  const hasCoordinates = lat !== null && lng !== null && !(lat === 0 && lng === 0);
  return {
    id, title, description: sharedEventText(string(row.brief_description), 240),
    location: sharedEventText(string(row.location_name), 120),
    address: sharedEventText(string(row.address), 160) || null,
    startsAt, endsAt, timeZone: "America/Chicago",
    city: sharedEventText(string(row.city), 80) || null,
    sourceName: "Texas A&M University Events Calendar", sourceUrl,
    listingKind: quality.listingKind, venueSetting: quality.venueSetting,
    latitude: hasCoordinates ? lat : null, longitude: hasCoordinates ? lng : null,
  };
}
export type PublicGuestEvent = NonNullable<ReturnType<typeof publicGuestEvent>> & { sourceScope?: "local" };

/// Editorial public community listings only. No nearby API, account lookup or
/// physical viewer coordinates are reused to produce this separate projection.
export function publicGuestLocalEvents(now: number): PublicGuestEvent[] {
  if (!Number.isFinite(now)) return [];
  return curatedLocalEvents(brazosCuratedOrigin, now).flatMap(row => {
    const sourceUrl = eventHTTPS(row.sourceUrl);
    const startsAt = date(row.startsAt);
    if (!sourceUrl || !startsAt) return [];
    return [{ id: row.id, title: row.title, description: row.description, location: row.address,
      address: row.address, startsAt, endsAt: date(row.endsAt), timeZone: "America/Chicago",
      city: row.city ?? null, latitude: row.latitude, longitude: row.longitude,
      sourceName: row.source, sourceUrl, sourceScope: "local", listingKind: "event",
      venueSetting: row.venueSetting ?? "unknown" }];
  });
}
