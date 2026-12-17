import { officialFeedPresentation } from "@/lib/events/officialFeedPresentation";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { guestCampus, guestDatabaseAudiences, guestEventLimit, publicGuestEvent, publicGuestLocalEvents, type PublicGuestEvent } from "@/lib/events/guestFeed";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
export async function GET(request: Request) {
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
  const query = new URL(request.url).searchParams;
  if (query.size > 1 || (query.size === 1 && query.get("campus") !== guestCampus)) {
    return NextResponse.json({ ok: false, message: "Guest events are currently available around Bryan and College Station." }, { status: 400, headers });
  }
  try {
    const now = Date.now();
    const iso = new Date(now).toISOString();
    const { data, error } = await createSupabaseAdminClient().from("campus_events")
      .select("id,campus_id,title,brief_description,location_name,address,city,latitude,longitude,starts_at,ends_at,audience,status,source_kind,source_url,verified_at,author_user_id,author_brand_id,is_campus_mint_system_post,organizer")
      .eq("campus_id", guestCampus).eq("source_kind", "university").eq("is_campus_mint_system_post", true)
      .is("author_user_id", null).is("author_brand_id", null).not("verified_at", "is", null)
      .in("audience", guestDatabaseAudiences).in("status", ["scheduled", "updated"])
      .or(`ends_at.gt.${iso},and(ends_at.is.null,starts_at.gt.${iso})`)
      .order("starts_at").order("id").limit(250);
    if (error) throw error;
    const events: PublicGuestEvent[] = publicGuestLocalEvents(now);
    for (const row of officialFeedPresentation(data ?? [])) {
      const event = publicGuestEvent(row, now);
      if (event) events.push(event);
      if (events.length >= guestEventLimit) break;
    }
    return NextResponse.json({ ok: true, campus: guestCampus, events }, { headers });
  } catch {
    return NextResponse.json({ ok: false, message: "Guest events are temporarily unavailable." }, { status: 503, headers });
  }
}
