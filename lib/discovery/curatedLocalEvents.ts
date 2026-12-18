import type { Event } from "../../types/event.ts";
import type { CatalogSearch } from "../events/catalogSearch.ts";
import { insideNearby, type Coordinates, type NearbyItem } from "./nearby.ts";

// First-party date/venue sources are linked below. Coordinate pins are solely
// for venue-level geofencing: Century Square (OSM way 544650597); church site
// historical marker (HMDB 170268). Display the organizer's published address.
// Editorial fallback; never copy source images or scrape a calendar in request time.
const verified = { systemGenerated: true, sourceTrust: "verified_source", sourceVerifiedAt: "2026-12-17T21:59:00Z" } as const;
const century = { ...verified, organizer:"Century Square", city:"College Station", region:"Texas", countryCode:"US",
  latitude:30.62571, longitude:-96.33893, category:"Social", source:"Century Square",
  address:"170 Century Square Dr, College Station, TX 77840",
  timeZone:"America/Chicago", listingKind:"event" } as const;
export const brazosCuratedOrigin = { latitude: 30.63, longitude: -96.34 } as const;
const firstFridayId = "aa23450f-0bd7-41ce-ae41-e0b933cbf204";
const items: readonly NearbyItem[] = [
  { ...verified, sourceVerifiedAt:"2026-12-18T00:33:00Z", organizer:"Destination Bryan",
    city:"Bryan", region:"Texas", countryCode:"US",
    // Area pin inside the Downtown Bryan Historic District (THC Atlas 2100012600).
    latitude:30.674, longitude:-96.374, id:firstFridayId,
    title:"First Friday in Historic Downtown Bryan",
    description:"Free street festival with live music, art demos and performances. January’s festival moves to Jan. 8.",
    address:"Historic Downtown Bryan, Bryan, TX 77803",
    startsAt:"2027-01-08T23:00:00Z", endsAt:"2027-01-09T04:00:00Z",
    timeZone:"America/Chicago", listingKind:"event", venueSetting:"outdoor", category:"Social",
    source:"Destination Bryan", sourceUrl:"https://www.eventeny.com/events/january-first-friday-in-downtown-bryan-35575/" },
  { ...century, id:"aa23450f-0bd7-41ce-ae41-e0b933cbf201", title:"Noon Year’s Eve",
    description:"A family countdown at noon, with a DJ, face painting and balloon artists.",
    startsAt:"2026-12-31T17:00:00Z", endsAt:"2026-12-31T19:00:00Z",
    sourceUrl:"https://www.century-square.com/events/detail/noon-years-eve1" },
  { ...century, id:"aa23450f-0bd7-41ce-ae41-e0b933cbf202", title:"S’mores & Strings",
    description:"Free live music and fireside s’mores on The Green.",
    startsAt:"2027-01-22T23:00:00Z", endsAt:"2027-01-23T02:00:00Z", venueSetting:"outdoor",
    sourceUrl:"https://www.century-square.com/events/detail/smores-strings" },
  { ...verified, organizer:"Concerts on Carter Creek", city:"Bryan", region:"Texas", countryCode:"US",
    latitude:30.6616167, longitude:-96.3635667,
    id:"aa23450f-0bd7-41ce-ae41-e0b933cbf203", title:"Brazos Valley Big Band at Concerts on Carter Creek",
    description:"A free local jazz concert, open to the community.",
    address:"1100 Carter Creek Parkway, Bryan, TX 77802",
    startsAt:"2027-01-31T23:00:00Z", timeZone:"America/Chicago", listingKind:"event",
    venueSetting:"indoor", category:"Social", source:"Concerts on Carter Creek",
    sourceUrl:"https://fpcbryan.org/concerts-on-carter-creek" },
];

export function curatedLocalEvents(origin: Coordinates, now = Date.now()): NearbyItem[] {
  return items.filter(row => Date.parse(row.endsAt ?? row.startsAt ?? "") > now && insideNearby(origin,row))
    .map(row=>({ ...row, website:row.sourceUrl }));
}

/** The organizer moved this occurrence only. Leave later months and other publishers alone. */
export function supersededCuratedMirror(url: string | null | undefined, start: string | undefined, editorial: readonly NearbyItem[]) {
  if (!start || !editorial.some(row => row.id === firstFridayId) || !url) return false;
  const time = Date.parse(start);
  if (!Number.isFinite(time)) return false;
  const date = new Intl.DateTimeFormat("en-CA", { timeZone:"America/Chicago", year:"numeric", month:"2-digit", day:"2-digit" }).format(time);
  if (!["2027-01-01","2027-01-08"].includes(date)) return false;
  try {
    const source = new URL(url);
    return source.origin === "https://www.destinationbryan.com" &&
      /^\/events\/(?:first-friday(?:-event|-in-historic-downtown-bryan)?|january-first-friday(?:-in-downtown-bryan)?)\/?$/.test(source.pathname);
  } catch { return false; }
}

export function curatedLocalSearch(campus: string, search: CatalogSearch, now: number) {
  const nearby = campus === "tamu" ? curatedLocalEvents(brazosCuratedOrigin, now) : [];
  const rows = nearby.flatMap((row): Event[] => {
    const text = [row.title, row.description, row.address, row.city, row.organizer, row.category].join(" ").normalize("NFC").toLowerCase();
    if (search.intent === "food" ||
        (search.intent === "outdoors" ? row.venueSetting !== "outdoor" : !search.terms.every(term => text.includes(term))) ||
        !row.startsAt || !row.timeZone || !row.sourceVerifiedAt) return [];
    const date = new Date(row.startsAt), timeZone = row.timeZone;
    return [{
      id:row.id, campus, title:row.title, description:row.description, category:row.category ?? "Social",
      listingKind:row.listingKind, venueSetting:row.venueSetting, eventStartAt:row.startsAt, eventEndAt:row.endsAt,
      date:new Intl.DateTimeFormat("en-US", {timeZone, dateStyle:"full"}).format(date),
      time:new Intl.DateTimeFormat("en-US", {timeZone, timeStyle:"short"}).format(date), timeZone,
      location:row.address, address:row.address, city:row.city, latitude:row.latitude, longitude:row.longitude,
      organizer:row.organizer, audience:"Public", rsvpCount:0, status:"scheduled", systemGenerated:true,
      sourceTrust:"verified_source", source:{sourceTitle:row.source, sourceUrl:row.sourceUrl,
        sourceType:"tourism", verifiedAt:row.sourceVerifiedAt},
    }];
  });
  return { rows, nearby };
}
