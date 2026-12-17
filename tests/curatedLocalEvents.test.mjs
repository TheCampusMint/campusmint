import assert from "node:assert/strict";
import test from "node:test";
import { curatedLocalEvents } from "../lib/discovery/curatedLocalEvents.ts";
test("three bounded local rows, real published sources, no copied media",()=>{
  const result=curatedLocalEvents({latitude:30.63,longitude:-96.34},Date.parse("2026-12-18T00:00:00Z"));
  assert.equal(result.length,3);
  assert.equal(new Set(result.map(row=>row.id)).size,3);
  assert.ok(result.every(row=>row.sourceUrl.startsWith("https://") && row.image===undefined && row.timeZone==="America/Chicago"));
  assert.equal(result.find(row=>row.title.startsWith("S’mores")).venueSetting,"outdoor");
});
test("far cities, expired cards and unknown-end cards after start stay off the feed",()=>{
  assert.equal(curatedLocalEvents({latitude:29.76,longitude:-95.37},0).length,0);
  const near={latitude:30.63,longitude:-96.34};
  assert.equal(curatedLocalEvents(near,Date.parse("2027-01-23T03:00:00Z")).length,1);
  assert.equal(curatedLocalEvents(near,Date.parse("2027-01-31T23:00:00Z")).length,0);
});
