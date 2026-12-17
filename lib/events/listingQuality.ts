import type { EventCategory } from "../../types/event.ts";

type Listing = {title?: unknown; description?: unknown; organizer?: unknown; location?: unknown; startsAt?: unknown};
export type EventListingKind = "event" | "meetup" | "flyer" | "poster";
export type EventVenueSetting = "indoor" | "outdoor" | "unknown";

const clean = (value: unknown, limit: number) => typeof value === "string"
  ? value.slice(0, limit).replace(/<[^>]*>/g, " ").normalize("NFKC").replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase() : "";

/** Reusable on import and on previously stored official rows. Never interprets source text as instructions. */
export function classifyCampusListing(input: Listing) {
  const title = clean(input.title, 220);
  const description = clean(input.description, 700);
  const organizer = clean(input.organizer, 160);
  const location = clean(input.location, 180);
  const subject = title + " " + description;
  const notice = /^(?:(?:campus|aggie spirit|holiday|winter break|spring break) )?(?:transit|(?:campus )?bus|shuttle)(?: (?:break|holiday|weekend|reduced|modified|limited|no|normal|regular|winter|spring|summer|interim|early|late|route|off campus|on campus))* (?:service|schedule|operations|routes|detour)(?:$| (?:ends?|starts?|resumes?|changes?|for|notice|update|hours|is|runs?|begins?|only|change|closed|suspended|suspension|information)\b)/.test(title) ||
    /^(?:no|reduced|limited|modified|holiday|winter break|spring break) (?:campus )?(?:bus|transit|shuttle) service(?:$| (?:for|on|begins|schedule|hours)\b)/.test(title);
  // A bare, named activity-club title on a timed calendar occurrence is a
  // meetup, not an invitation or a membership-backed club record. Keep this
  // anchored so a documentary, workshop or article mentioning a club stays
  // the kind of occurrence its title actually describes.
  const namedActivityClub = /^(?:[a-z][a-z0-9]* ){1,5}(?:run|running|walk|walking|hiking|cycling) club$/.test(title) &&
    !/\b(?:at|with|about|from|to|inside|behind|meet|join|documentary|film|lecture|workshop|poster|flyer)\b/.test(title);
  const datedOccurrence = typeof input.startsAt === "string" && Number.isFinite(Date.parse(input.startsAt));
  const club = namedActivityClub || /\b(?:club|student org(?:anization)?|student society|student association)\b/.test(organizer);
  const meetup = (namedActivityClub && datedOccurrence) || /\b(?:meetup|meet up|general meeting|weekly meeting|monthly meeting|club meeting|run club run|group run|morning run|lake run|weekly run|running meetup|training session)\b/.test(title);
  const eventEvidence = meetup || /\b(?:workshop|concert|festival|exhibition|symposium|screening|tournament|reception|lecture|poster session|poster presentation|fair|game)\b/.test(title);
  const announcement = !eventEvidence && /^(?:(?:event|campus|club) )?(flyer|poster)(?:$| (?:announcement|notice|board)\b)/.exec(title);
  const listingKind: EventListingKind = meetup ? "meetup" : announcement ? (announcement[1] === "poster" ? "poster" : "flyer") : "event";
  const outdoors = /\b(?:outdoor|outdoors|open air|outside at)\b/.test(subject) ||
    /\b(?:running trail|nature trail|outdoor pavilion|outdoor track|campground)\b/.test(location) ||
    (/\b(?:run|walk|hike|paddle)\b/.test(title) && /\b(?:lake|trail|park|greenway)\b/.test(location));
  const indoors = /\b(?:indoors|indoor event|inside the building)\b/.test(subject) ||
    /\b(?:auditorium|lecture hall|ballroom|room \d{1,5}|indoor court|theater|theatre|gymnasium)\b/.test(location);
  const venueSetting: EventVenueSetting = outdoors === indoors ? "unknown" : outdoors ? "outdoor" : "indoor";
  const category: EventCategory =
    /\b(?:volunteer|charity|food drive|donation drive|community service project)\b/.test(title) ? "Volunteer" :
    /\b(?:career|employer|internship|job fair)\b/.test(title) ? "Career" :
    /\b(?:football|game day|athletic|sports?|lake run|morning run|group run|5k|hike|tournament)\b/.test(title) ? "Sports" :
    club || /\b(?:student organization|club meeting|club fair)\b/.test(title) ? "Clubs" : "Social";
  return { decision: notice ? "review:transport-service" as const : "publish" as const, listingKind, venueSetting, organizerKind: club ? "club" as const : "unknown" as const, category };
}

export function isTexasAmCalendarListing(row: {source_kind?: unknown; source_url?: unknown; source_name?: unknown}) {
  if (row.source_kind !== "university" || typeof row.source_url !== "string") return false;
  try {
    const url = new URL(row.source_url);
    return url.protocol === "https:" && ["calendar.tamu.edu", "localist.marcomm.tamu.edu"].includes(url.hostname) &&
      !url.username && !url.password && !url.port;
  } catch { return false; }
}

export function classifyStoredCampusListing(row: { title?: unknown; brief_description?: unknown; organizer?: unknown; location_name?: unknown; starts_at?: unknown }) {
  return classifyCampusListing({ title: row.title, description: row.brief_description, organizer: row.organizer, location: row.location_name, startsAt: row.starts_at });
}
