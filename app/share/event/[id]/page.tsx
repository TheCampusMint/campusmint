import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { bryanEvent } from "@/lib/discovery/bryan";
import { eventItem, publicEventSources } from "@/lib/discovery/events";
import { classifyStoredCampusListing, isTexasAmCalendarListing } from "@/lib/events/listingQuality";
import { directionsForEvent, eventHTTPS, formatSharedEventTime, sharedEventText } from "@/lib/events/publicEventShare";
import { SharedItem } from "@/components/sharing/SharedItem";

export const dynamic = "force-dynamic";
const robots = { index: false, follow: false };
const loadPublicEvent = cache(async (raw: string) => {
  let id: string;
  try { id = decodeURIComponent(raw); } catch { return null; }
  if (id.startsWith("bryan:")) return bryanEvent(id.slice(6));
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  const result = await createSupabaseAdminClient().from("campus_events").select("id,title,brief_description,address,location_name,city,latitude,longitude,timezone,starts_at,ends_at,source_name,source_url,source_kind,organizer,audience").eq("id", id)
    .in("status", ["scheduled", "updated"]).in("source_kind", publicEventSources)
    .eq("is_campus_mint_system_post", true).not("verified_at", "is", null)
    .is("author_user_id", null).is("author_brand_id", null).maybeSingle();
  const row = result.data;
  if (result.error || !row) return null;
  const officialCampus = isTexasAmCalendarListing(row);
  const audience = row.audience?.trim().toLowerCase();
  const publicAudience = audience === "public" || audience === "open to the public" ||
    audience === "general public" || audience === "everyone" ||
    (officialCampus && audience === "campus community");
  if (!publicAudience || (officialCampus && classifyStoredCampusListing(row).decision !== "publish")) return null;
  return eventItem(row);
});

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await loadPublicEvent((await params).id);
  if (!event) return { title: "Shared Event", robots };
  const title = sharedEventText(event.title, 100) || "Shared Event";
  const description = sharedEventText(event.description, 180) || sharedEventText(event.address, 160);
  return { title, description, robots, openGraph: { title, description, type: "website" }, twitter: { card: "summary", title, description } };
}

export default async function EventPage({ params }: Props) {
  const event = await loadPublicEvent((await params).id);
  if (!event) notFound();
  const directions = directionsForEvent(event);
  const official = eventHTTPS(event.website);
  const when = formatSharedEventTime(event.startsAt, event.timeZone);
  // No explicit publication/media-rights field is provided by this public DTO.
  // Source imagery is intentionally not embedded or advertised in share previews.
  return <SharedItem>
    <h1 className="text-2xl font-bold">{event.title}</h1>
    {when && <time dateTime={event.startsAt} className="block text-[var(--app-accent)]">{when}</time>}
    <p>{event.description}</p>
    <p className="text-sm text-[var(--app-text-secondary)]">{event.address}</p>
    <nav aria-label="Event links" className="flex flex-wrap gap-x-4 text-sm font-semibold underline underline-offset-2">
      {official && <a className="py-3" href={official} target="_blank" rel="noreferrer">{event.source || "Official source"} ↗</a>}
      {directions && <><a className="py-3" href={directions.apple} target="_blank" rel="noreferrer">Apple Maps</a>
        <a className="py-3" href={directions.google} target="_blank" rel="noreferrer">Google Maps</a></>}
    </nav>
  </SharedItem>;
}
