import test from "node:test";
import assert from "node:assert/strict";
import { directionsForEvent, eventHTTPS, publicEventShare } from "../lib/events/publicEventShare.ts";
const event = {
  title: "Early Lake Run", description: "<b>Bring water.</b>", sourceTrust: "verified_source", systemGenerated: true,
  eventStartAt: "2027-01-06T15:45:00.000Z", timeZone: "America/Chicago", location: "Lake Bryan", address: "8200 Sandy Point Rd, Bryan, TX",
  latitude: 30.7006, longitude: -96.4608, source: {verifiedAt:"2026-12-01",sourceUrl:"https://calendar.tamu.edu/live/events/1"},
};
test("public event shares readable facts and exact, independently encoded directions", () => {
  const payload = publicEventShare(event);
  assert.equal(payload.url, event.source.sourceUrl);
  assert.match(payload.text, /Early Lake Run\nJan 6, 2027, 9:45 AM\nLake Bryan · 8200 Sandy Point Rd/);
  assert.match(payload.text,/Bring water\./);
  assert.equal(new URL(directionsForEvent(event).google).searchParams.get("destination"),"30.7006,-96.4608");
  assert.equal(new URL(directionsForEvent({...event,latitude:null}).apple).searchParams.get("daddr"),event.address);
  assert.equal(directionsForEvent({latitude:99,longitude:0}),null);
});
test("private, spoofed, credential-bearing and insecure sources cannot be shared", () => {
  assert.equal(publicEventShare({...event,systemGenerated:false}),null);
  assert.equal(publicEventShare({...event,sourceTrust:"authenticated_organizer"}),null);
  assert.equal(publicEventShare({...event,source:{...event.source,sourceUrl:"javascript:alert(1)"}}),null);
  assert.equal(eventHTTPS("https://user:pass@example.com"),null);
  assert.equal(eventHTTPS("http://example.com"),null);
});
