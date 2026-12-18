import "server-only";
import { officialFeedPresentation } from "../events/officialFeedPresentation";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { insideNearby, listingLocality, safeWebUrl, type Coordinates, type NearbyItem } from "./nearby";
import { classifyStoredCampusListing, isTexasAmCalendarListing } from "../events/listingQuality";
import { bryanEvents } from "./bryan";
import { curatedLocalEvents, supersededCuratedMirror } from "./curatedLocalEvents";
export function eventItem(row: Record<string, unknown>): NearbyItem {
  const quality = isTexasAmCalendarListing(row) ? classifyStoredCampusListing(row) : null;
  const approved = row.is_campus_mint_system_post === true &&
    typeof row.verified_at === "string" && Number.isFinite(Date.parse(row.verified_at)) &&
    row.author_user_id === null && row.author_brand_id === null && typeof row.source_kind === "string" &&
    publicEventSources.includes(row.source_kind);
  const provenance = approved ? {systemGenerated:true as const, sourceTrust:"verified_source" as const,
    sourceVerifiedAt:String(row.verified_at), ...(typeof row.organizer === "string" ? {organizer:row.organizer} : {})} : {};
  return {...provenance,...listingLocality(row.city), ...(quality && {listingKind: quality.listingKind, venueSetting: quality.venueSetting, organizerKind: quality.organizerKind, category: quality.category}),id:String(row.id),title:String(row.title),description:String(row.brief_description ?? ""),address:String(row.address ?? row.location_name ?? ""),latitude:Number(row.latitude),longitude:Number(row.longitude),timeZone:String(row.timezone ?? "UTC"),startsAt:String(row.starts_at),endsAt:row.ends_at ? String(row.ends_at) : undefined,source:String(row.source_name),sourceUrl:safeWebUrl(row.source_url) ?? "",website:safeWebUrl(row.source_url),image:safeWebUrl(row.image_url)};
}
export const publicEventSources = ["university","city","tourism","venue","trusted_public"];
export async function nearbyEvents(origin: Coordinates) {
  const admin = createSupabaseAdminClient();
  const [stored, bryan] = await Promise.allSettled([
    admin.from("campus_events").select("*").in("status",["scheduled","updated"]).in("source_kind",publicEventSources)
      .gte("latitude",origin.latitude-.15).lte("latitude",origin.latitude+.15)
      .or(`ends_at.gt.${new Date().toISOString()},and(ends_at.is.null,starts_at.gt.${new Date().toISOString()})`).order("starts_at").order("id").limit(500),
    bryanEvents(origin),
  ]);
  const failed = stored.status === "rejected" || !!stored.value.error || bryan.status === "rejected";
  const rows = stored.status === "fulfilled" && !stored.value.error ? officialFeedPresentation(stored.value.data ?? []).filter(r=>r.latitude != null && r.longitude != null && (!isTexasAmCalendarListing(r) || classifyStoredCampusListing(r).decision === "publish")).map(eventItem) : [];
  const editorial = curatedLocalEvents(origin);
  const all = [...editorial, ...rows, ...(bryan.status === "fulfilled" ? bryan.value : [])]
    .filter(i => insideNearby(origin,i) && !supersededCuratedMirror(i.sourceUrl, i.startsAt, editorial));
  const seen = new Set<string>();
  return { items:all.filter(i=>{const key=JSON.stringify([i.title.toLowerCase().trim(), i.startsAt, i.address.toLowerCase().trim()]);if(seen.has(key))return false;seen.add(key);return true;}).sort((a,b)=>Date.parse(a.startsAt ?? "")-Date.parse(b.startsAt ?? "")), partial:failed };
}
