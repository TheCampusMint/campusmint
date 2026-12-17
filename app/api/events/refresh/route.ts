import { NextResponse } from "next/server";

import { universities } from "@/data/universities";
import { getEventDistanceFromCampus, isEventInsideCampusRadius } from "@/lib/events/geography";
import { getAutomatedEventSourceAdapters } from "@/lib/events/providers/registry";
import { eventWriteRequired, officialEventSourceUrl, scheduledRefreshStatus } from "@/lib/events/refreshWindow";
import { auditSecurityEvent, consumeRateLimit, validCronSecret } from "@/lib/security/server";
import { findEquivalentEvent, type DiscoveredEvent } from "@/lib/events/systemEventIngestion";
import { createSupabaseAdminClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import type { Event } from "@/types/event";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const maximumAccepted = 800;
const batchSize = 80;
let active = false;
const normalizedTitle = (title: string) => title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function databaseEvent(event: DiscoveredEvent) {
  return {
    campus_id: event.campus, title: event.title, normalized_title: normalizedTitle(event.title), brief_description: event.description || null,
    starts_at: event.eventStartAt, ends_at: event.eventEndAt ?? null, timezone: event.timeZone, location_name: event.location,
    address: event.address ?? null, city: event.city ?? null, latitude: event.latitude ?? null, longitude: event.longitude ?? null,
    organizer: event.organizer ?? null, category: event.category, audience: event.audience, source_kind: event.source?.sourceType === "university" ? "university" : "trusted_public",
    source_name: event.source?.sourceTitle ?? "Unknown", source_url: event.source?.sourceUrl ?? null, source_event_id: event.source?.sourceEventId ?? null,
    source_updated_at: event.source?.sourceUpdatedAt ?? null, ingested_at: event.source?.ingestedAt ?? new Date().toISOString(), verified_at: event.source?.verifiedAt ?? new Date().toISOString(),
    status: event.status ?? "scheduled", image_url: event.source?.officialImageUrl ?? null, is_campus_mint_system_post: true,
    distance_from_campus_miles: getEventDistanceFromCampus(event, universities[event.campus as keyof typeof universities]),
  };
}

export async function GET(request: Request) {
  if (!validCronSecret(request)) return json({ ok: false }, 401);
  if (!hasSupabaseServerConfig()) return json({ ok: false, message: "Event storage is not configured." }, 503);
  if (active) return json({ ok: true, skipped: "refresh_in_progress" });
  active = true;
  try {
    // Reuse the database-backed service-only ingress quota to cap repeated
    // calls across instances. Idempotent upserts cover fixed-window edges.
    const budget = await consumeRateLimit("events.official-refresh", "global", 1, 600);
    if (!budget.allowed) return json({ ok: true, skipped: "refresh_cooldown" });
    const now = new Date(); const end = new Date(now.getTime() + 120 * 86_400_000);
    const admin = createSupabaseAdminClient();
    const report: Array<{ adapter: string; fetched: number; accepted: number; written: number; error?: string }> = [];
    for (const adapter of getAutomatedEventSourceAdapters()) {
      const entry = { adapter: adapter.id, fetched: 0, accepted: 0, written: 0 };
      try {
        const campus = universities[adapter.campusId as keyof typeof universities];
        if (!campus) throw Error("Unknown source campus.");
        const fetched = await adapter.fetchEvents({ startsAt: now, endsAt: end });
        entry.fetched = fetched.length;
        const unique = new Map<string, DiscoveredEvent>();
        for (const event of fetched) {
          const sourceId = event.source?.sourceEventId;
          const startsAt = Date.parse(event.eventStartAt);
          const endsAt = Date.parse(event.eventEndAt ?? event.eventStartAt);
          if (!sourceId || event.campus !== adapter.campusId || event.source.sourceType !== "university" ||
              event.sourceTrust !== "verified_source" || !officialEventSourceUrl(event.source.sourceUrl, adapter.sourceUrl) ||
              event.status === "cancelled" || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= now.getTime() || startsAt > end.getTime() ||
              !isEventInsideCampusRadius(event, campus)) continue;
          const previous = unique.get(sourceId);
          if (!previous || event.eventStartAt < previous.eventStartAt) unique.set(sourceId, event);
        }
        const eligible = [...unique.values()];
        if (eligible.length > maximumAccepted) throw Error("Eligible event cap reached.");
        const { data: brandRows, error: brandError } = await admin.from("campus_events")
          .select("id,campus_id,title,brief_description,starts_at,ends_at,timezone,location_name,address,city,latitude,longitude,organizer,category,audience,source_name,source_url,source_event_id,verified_at,status,author_brand_id,author_user_id")
          .eq("campus_id", adapter.campusId).eq("source_kind", "brand")
          .lte("starts_at", end.toISOString()).or(`ends_at.gt.${now.toISOString()},and(ends_at.is.null,starts_at.gt.${now.toISOString()})`);
        if (brandError) throw brandError;
        const brandEvents: Event[] = (brandRows ?? []).map((row) => ({
          id: row.id, campus: row.campus_id, title: row.title, description: row.brief_description ?? "",
          eventStartAt: row.starts_at, ...(row.ends_at ? { eventEndAt: row.ends_at } : {}), timeZone: row.timezone,
          date: row.starts_at, time: row.starts_at, location: row.location_name, address: row.address, city: row.city,
          latitude: row.latitude === null ? null : Number(row.latitude), longitude: row.longitude === null ? null : Number(row.longitude),
          organizer: row.organizer, category: row.category, audience: row.audience ?? "Campus community", rsvpCount: 0,
          status: row.status, authorBrandId: row.author_brand_id, authorUserId: row.author_user_id, systemGenerated: false,
          sourceTrust: "authenticated_organizer", source: { sourceTitle: row.source_name, sourceUrl: row.source_url ?? "", sourceType: "brand", sourceEventId: row.source_event_id, verifiedAt: row.verified_at },
        }));
        const accepted = eligible.filter(event => !findEquivalentEvent(event, brandEvents)).map(databaseEvent);
        entry.accepted = accepted.length;
        for (let i = 0; i < accepted.length; i += batchSize) {
          const slice = accepted.slice(i, i + batchSize);
          const { data: stored, error: readError } = await admin.from("campus_events")
            .select("campus_id,title,normalized_title,brief_description,starts_at,ends_at,timezone,location_name,address,city,latitude,longitude,organizer,category,audience,source_kind,source_name,source_url,source_event_id,source_updated_at,status,image_url,is_campus_mint_system_post,distance_from_campus_miles")
            .eq("source_kind", "university").in("source_event_id", slice.flatMap(row => row.source_event_id ? [row.source_event_id] : []));
          if (readError) throw readError;
          const prior = new Map((stored ?? []).map(row => [row.source_event_id, row]));
          const changed = slice.filter(row => eventWriteRequired(row, prior.get(row.source_event_id)));
          if (!changed.length) continue;
          const { error } = await admin.from("campus_events").upsert(changed, { onConflict: "source_kind,source_event_id" });
          if (error) throw error;
          entry.written += changed.length;
        }
        report.push(entry);
      } catch {
        report.push({ ...entry, error: "source_refresh_failed" });
      }
    }
    const status = scheduledRefreshStatus(report);
    // Operational success can be checked even when the calendar did not
    // change. Never store credentials, provider payloads or account identity.
    await auditSecurityEvent("events.official-refresh", status === 200 ? "allowed" : "error");
    console.info(JSON.stringify({ kind: "official_events_refresh", ok: status === 200, report }));
    return json({ ok: status === 200, refreshedAt: now.toISOString(), report }, status);
  } catch {
    console.warn(JSON.stringify({ kind: "official_events_refresh", ok: false, error: "refresh_guard_unavailable" }));
    return json({ ok: false, message: "Event refresh temporarily unavailable." }, 503);
  } finally { active = false; }
}
