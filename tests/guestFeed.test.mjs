import test from "node:test";
import assert from "node:assert/strict";
import { publicGuestEvent, publicGuestLocalEvents } from "../lib/events/guestFeed.ts";
import { apiPolicy } from "../lib/security/policy.ts";
const now = Date.parse("2027-01-05T15:00:00Z");
const row = {
  id:"ef84bfa3-a58e-45f3-adb5-ad0d77d5aed4", title:"Early Lake Run", description:"<script>ignored</script>",
  brief_description:"Bring water.",location_name:"Lake Bryan", campus_id:"tamu", city:"Bryan",
  audience:"Campus community", status:"scheduled", source_kind:"university", is_campus_mint_system_post:true,
  source_url:"https://calendar.tamu.edu/live/events/502-early-lake-run", verified_at:"2027-01-04T15:00:00Z",
  starts_at:"2027-01-05T16:00:00Z", ends_at:null, author_user_id:null, author_brand_id:null,
  latitude:30.70, longitude:-96.46, organizer:"Aggie Running Club",
  member_only_data:"never serialized", image_url:"https://example.net/unapproved.png",
};
test("guest feed uses a dedicated capped unauthenticated GET-only policy", () => {
  assert.equal(apiPolicy("/api/guest/feed","GET").auth,false);
  assert.equal(apiPolicy("/api/guest/feed","GET").limit,30);
  for (const method of ["HEAD","POST","PUT","PATCH","DELETE","OPTIONS"]) assert.equal(apiPolicy("/api/guest/feed",method).auth,true);
  assert.equal(apiPolicy("/api/guest/feed/extra","GET").auth,true);
  assert.equal(apiPolicy("/api/mintz","GET").auth,true);
});
test("guest output includes only explicit public venue/listing details", () => {
  const event = publicGuestEvent(row, now);
  assert.equal(event.listingKind,"meetup");
  assert.equal(event.venueSetting,"outdoor");
  assert.equal(event.latitude,30.70);
  assert.equal(event.longitude,-96.46);
  for (const forbidden of ["organizer","member_only_data","image_url","audience","verified_at","author_user_id"]) assert.equal(Object.hasOwn(event,forbidden),false);
});
test("guest output rejects private, unverified, transit, non-official and stale rows", () => {
  for (const patch of [
    {audience:"Invitees only"}, {author_user_id:"owner"}, {author_brand_id:"brand"},
    {source_kind:"brand"}, {is_campus_mint_system_post:false}, {verified_at:null}, {status:"cancelled"},
    {source_url:"https://calendar.tamu.edu.evil.tld/live/events/123"}, {source_url:"https://calendar.tamu.edu/live/events/1?signature=secret"},
    {source_url:"https://calendar.tamu.edu/internal/123"}, {campus_id:"uh"}, {starts_at:"2027-01-04T00:00:00Z"},
    {title:"Transit Service Ends Early"}
  ]) assert.equal(publicGuestEvent({...row,...patch},now),null,JSON.stringify(patch));
});

test("public guest calendar safely downloads exact timing without fabricating an end", async () => {
  const { publicEventCalendar } = await import("../lib/events/publicEventCalendar.ts");
  const calendar = publicEventCalendar(publicGuestEvent({...row,title:"Early Run\r\nEND:VEVENT",address:"Lake Bryan, TX"},now),"2027-01-05T00:00:00Z");
  assert.match(calendar,/DTSTART:20270105T160000Z/);
  assert.doesNotMatch(calendar,/DTEND:/);
  assert.match(calendar,/LOCATION:Lake Bryan\\, TX/);
  assert.equal(calendar.split("\r\n").filter(line => line === "END:VEVENT").length,1);
});


test("guest local events are static public listings with no user records or media", () => {
  const local = publicGuestLocalEvents(Date.parse("2026-12-18T00:00:00Z"));
  assert.equal(local.length, 4);
  assert.ok(local.every(event => event.sourceScope === "local" &&
    /^[a-f\d-]{36}$/i.test(event.id) && event.sourceUrl.startsWith("https://") &&
    !Object.hasOwn(event, "author") && !Object.hasOwn(event, "image")));
  assert.equal(publicGuestLocalEvents(Date.parse("2027-02-01T00:00:00Z")).length, 0);
});
