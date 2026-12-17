import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { eventWriteRequired, officialEventSourceUrl, scheduledRefreshStatus, texasCalendarRanges } from "../lib/events/refreshWindow.ts";

test("official event schedule uses the protected GET half-hour route without duplicating its legacy job", () => {
  const plan = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(plan.schedules["campus-event-refresh"], {schedule:"*/30 * * * *", path:"/api/events/refresh",requestMethod:"GET"});
  assert.ok(!plan.crons.some(job => job.path === "/api/events/refresh"));
  assert.deepEqual(plan.crons.map(job => job.path), ["/api/sports/refresh","/api/security/cleanup"]);
});
test("calendar windows cover 120 days within a bounded range and refresh near term faster", () => {
  const ranges = texasCalendarRanges(new Date("2026-12-18T04:00:00Z"), new Date("2027-04-17T04:00:00Z"));
  assert.equal(ranges[0].start, "2026-12-16"); // Chicago still Dec 17, with overnight buffer
  assert.equal(ranges.at(-1).end, "2027-04-17");
  assert.ok(ranges.length <= 10);
  assert.equal(ranges[0].revalidate, 900);
  assert.ok(ranges.slice(1).every((range, index) => range.start === ranges[index].end && range.revalidate === 21600));
  assert.throws(() => texasCalendarRanges(new Date("2026-01-01"), new Date("2027-01-01")), /bounds/);
});
test("unchanged event rows do not write again, but material changes do", () => {
  const item = {title:"Public lecture", starts_at:"2027-01-01T22:00:00.000Z", latitude:"30.610001", verified_at:"2026-12-20", ingested_at:"2026-12-20", address:null};
  const stored = {...item, starts_at:"2027-01-01T22:00:00+00:00", latitude:30.61, verified_at:"2026-12-18", ingested_at:"2026-12-18"};
  assert.equal(eventWriteRequired(item, stored), false);
  assert.equal(eventWriteRequired({...item, title:"Rescheduled lecture"}, stored), true);
  assert.equal(eventWriteRequired({...item, address:"MSC, College Station"}, stored), true);
  assert.equal(eventWriteRequired(item), true);
});
test("official HTTPS URLs only; provider failures and absent reports are non-2xx", () => {
  const home = "https://calendar.tamu.edu/";
  assert.equal(officialEventSourceUrl("https://calendar.tamu.edu/event/1234", home), true);
  assert.equal(officialEventSourceUrl("https://calendar.tamu.edu.example.org/event/1234", home), false);
  assert.equal(officialEventSourceUrl("https://name@calendar.tamu.edu/event/1234", home), false);
  assert.equal(officialEventSourceUrl("http://calendar.tamu.edu/event/1234", home), false);
  assert.equal(scheduledRefreshStatus([{}]), 200);
  assert.equal(scheduledRefreshStatus([{}, {error:"source_refresh_failed"}]), 503);
  assert.equal(scheduledRefreshStatus([]), 503);
});
