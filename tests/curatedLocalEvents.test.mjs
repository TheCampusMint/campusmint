import assert from "node:assert/strict";
import test from "node:test";
import { curatedLocalEvents, curatedLocalSearch, supersededCuratedMirror } from "../lib/discovery/curatedLocalEvents.ts";
test("four bounded local rows, real published sources, no copied media",()=>{
  const result=curatedLocalEvents({latitude:30.63,longitude:-96.34},Date.parse("2026-12-18T00:00:00Z"));
  assert.equal(result.length,4);
  assert.equal(new Set(result.map(row=>row.id)).size,4);
  assert.ok(result.every(row=>row.sourceUrl.startsWith("https://") && row.image===undefined && row.timeZone==="America/Chicago"));
  assert.equal(result.find(row=>row.title.startsWith("S’mores")).venueSetting,"outdoor");
});
test("far cities, expired cards and unknown-end cards after start stay off the feed",()=>{
  assert.equal(curatedLocalEvents({latitude:29.76,longitude:-95.37},0).length,0);
  const near={latitude:30.63,longitude:-96.34};
  assert.equal(curatedLocalEvents(near,Date.parse("2027-01-23T03:00:00Z")).length,1);
  assert.equal(curatedLocalEvents(near,Date.parse("2027-01-31T23:00:00Z")).length,0);
});

test("First Friday matches Outdoors and title, expires, and corrects only the January mirror", () => {
  const now=Date.parse("2026-12-18T00:00:00Z");
  const title={intent:"text",terms:["first","friday","historic","downtown","bryan"]};
  const {rows:out,nearby}=curatedLocalSearch("tamu",{intent:"outdoors",terms:["outdoors"]},now);
  const event=out.find(row=>row.title.startsWith("First Friday"));
  assert.equal(event?.eventStartAt,"2027-01-08T23:00:00Z");
  assert.equal(event.eventEndAt,"2027-01-09T04:00:00Z");
  assert.deepEqual(curatedLocalSearch("tamu",title,now).rows.map(row=>row.id),[event.id]);
  assert.equal(curatedLocalSearch("nyu",title,now).rows.length,0);
  assert.equal(curatedLocalSearch("tamu",title,Date.parse(event.eventEndAt)).rows.length,0);
  const mirror="https://www.destinationbryan.com/events/first-friday-event/";
  assert.equal(supersededCuratedMirror(mirror,event.eventStartAt,nearby),true);
  assert.equal(supersededCuratedMirror(mirror,"2027-01-01T23:00:00Z",nearby),true);
  assert.equal(supersededCuratedMirror(mirror,"2027-02-05T23:00:00Z",nearby),false);
  assert.equal(supersededCuratedMirror("https://www.destinationbryan.com/events/another-festival/",event.eventStartAt,nearby),false);
});
