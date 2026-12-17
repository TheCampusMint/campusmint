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
const items: readonly NearbyItem[] = [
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
