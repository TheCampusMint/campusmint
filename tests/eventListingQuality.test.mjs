import test from "node:test";
import assert from "node:assert/strict";
import { classifyCampusListing, classifyStoredCampusListing, isTexasAmCalendarListing } from "../lib/events/listingQuality.ts";
test("official operational transit notices stay reviewable but not publishable", () => {
  for (const title of ["Transit Break Service", "Transit Service Ends Early", "Transit: No Service", "Holiday Bus Service Hours", "No Transit Service for Winter Break"]) {
    assert.equal(classifyCampusListing({title}).decision,"review:transport-service",title);
  }
  assert.equal(classifyCampusListing({title:"Transit Equity Workshop"}).decision,"publish");
  assert.equal(classifyCampusListing({title:"‘Interference: Light in Transition’ Art Exhibition"}).decision,"publish");
});
test("early lake run is an outdoor meetup hosted by a club, not a club profile", () => {
  const match = classifyCampusListing({title:"Early Lake Run",location:"Lake Bryan",organizer:"Aggie Running Club"});
  assert.deepEqual(match,{decision:"publish",listingKind:"meetup",organizerKind:"club",venueSetting:"outdoor",category:"Sports"});
});
test("flyer only with explicit title, poster session still event, uncertain venue unknown", () => {
  assert.equal(classifyCampusListing({title:"Club Flyer Announcement"}).listingKind,"flyer");
  assert.equal(classifyCampusListing({title:"Campus Poster Announcement"}).listingKind,"poster");
  assert.equal(classifyCampusListing({title:"Poster Session",location:"Room 220"}).listingKind,"event");
  assert.equal(classifyCampusListing({title:"Poster Session",location:"Room 220"}).venueSetting,"indoor");
  assert.equal(classifyCampusListing({title:"Poster Session",location:"Kyle Field"}).venueSetting,"unknown");
  assert.equal(classifyCampusListing({title:"Outdoor concert",location:"Main Ballroom"}).venueSetting,"unknown");
});
test("stored official legacy rows use same guard, not other providers or HTTPS lookalikes", () => {
  const row={source_kind:"university", source_url:"https://calendar.tamu.edu/transportation/event/123",title:"Transit: No Service"};
  assert.equal(isTexasAmCalendarListing(row),true);
  assert.equal(classifyStoredCampusListing(row).decision,"review:transport-service");
  assert.equal(isTexasAmCalendarListing({...row,source_url:"https://calendar.tamu.edu.example.net/"}),false);
  assert.equal(isTexasAmCalendarListing({...row,source_kind:"brand"}),false);
});

test("Lake Walk Run Club's exact listed occurrence is a club-hosted meetup, never a joinable club", () => {
  const listing = classifyStoredCampusListing({
    title:"Lake Walk Run Club", starts_at:"2026-12-18T06:30:00-06:00", location_name:"Lake Walk",
    organizer:"Texas A&M University",
  });
  assert.equal(listing.listingKind,"meetup");
  assert.equal(listing.organizerKind,"club");
  assert.equal(listing.category,"Clubs");
  for (const key of ["id","clubId","organizationId","canJoin","membership"]) assert.equal(Object.hasOwn(listing,key),false);
});

test("a title-only named running club is a meetup only for a dated occurrence, not a poster or workshop", () => {
  const startsAt = "2026-12-18T06:30:00-06:00";
  assert.equal(classifyCampusListing({ title:"BCS Community Running Club", startsAt }).listingKind,"meetup");
  assert.equal(classifyCampusListing({ title:"BCS Community Running Club" }).listingKind,"event");
  assert.equal(classifyCampusListing({ title:"Documentary about Lake Walk Run Club", startsAt }).organizerKind,"unknown");
  assert.equal(classifyCampusListing({ title:"Lake Walk Run Club Workshop", organizer:"Lake Walk Run Club", startsAt }).listingKind,"event");
  assert.equal(classifyCampusListing({ title:"Club Poster Announcement", organizer:"Lake Walk Run Club", startsAt }).listingKind,"poster");
});
