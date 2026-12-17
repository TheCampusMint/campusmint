import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
const hook = registerHooks({ resolve(id, context, next) {
  return id === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(id, context);
} });
const { texasAmCalendarAdapter, normalizeTexasAmLiveWhalePayload } = await import("../lib/events/providers/texasAmCalendar.ts");
hook.deregister();
const startsAt = new Date("2026-12-15T12:00:00Z");
const endsAt = new Date("2026-12-30T12:00:00Z");
const row = { id: 201, url: "https://calendar.tamu.edu/live/events/101-example", title: "Example",
  location_title: "MSC", timezone: "America/Chicago", date_iso: "2026-12-16T12:00:00-06:00",
  location_latitude: 30.61, location_longitude: "-96.34", event_types_campus: ["Bryan-College Station"] };
test("official fallback preserves occurrence identity and rejects duplicates, unsupported places and past events", () => {
  const rows = normalizeTexasAmLiveWhalePayload([row, row, {...row,id:202}, {...row,id:203,is_canceled:true},
    {...row,id:204,event_types_campus:["Galveston"]},{...row,id:205,url:"https://example.org/live/events/123"},
    {...row,id:206,date_iso:"2026-12-14T12:00:00-06:00"},{...row,id:207,location_latitude:" "}
  ], startsAt, endsAt);
  assert.deepEqual(rows.map(event => event.source.sourceEventId), ["livewhale-201","livewhale-202"]);
  assert.equal(rows[0].eventStartAt, "2026-12-16T18:00:00.000Z");
  assert.equal(rows[0].longitude, -96.34);
  assert.equal(rows[0].source.officialImageUrl, undefined);
});
test("real adapter falls back only when Localist route is missing and rejects malformed data", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url) =>
    String(url).includes("/live/json/events/start_date/") ? Response.json([row]) : new Response(null,{status:404}));
  assert.equal((await texasAmCalendarAdapter.fetchEvents({startsAt,endsAt})).length,1);
  assert.equal(fetch.mock.callCount(), 3);
  assert.match(fetch.mock.calls[1].arguments[0], /start_date\/2026-12-14\/end_date\/2026-12-28\/max\/1000$/);
  assert.match(fetch.mock.calls[2].arguments[0], /start_date\/2026-12-28\/end_date\/2026-12-31\/max\/1000$/);
  fetch.mock.mockImplementation(async () => new Response(null,{status:503}));
  await assert.rejects(texasAmCalendarAdapter.fetchEvents({startsAt,endsAt}), /503/);
  fetch.mock.mockImplementation(async () => Response.json({notEvents:[]}));
  await assert.rejects(texasAmCalendarAdapter.fetchEvents({startsAt,endsAt}), /unexpected format/);
});
test("real normalization discards holiday bus notices and retains an actual lake meetup", () => {
  const warnings = ["Transit Break Service", "Transit Service Ends Early", "Transit: No Service"].map((title, i) => ({...row, id:301+i, title}));
  const running = {...row,id:305,title:"Early Lake Run",location_title:"Lake Bryan",group_title:"Aggie Running Club"};
  const results = normalizeTexasAmLiveWhalePayload([...warnings,running], startsAt, endsAt);
  assert.deepEqual(results.map(item => [item.title, item.category]), [["Early Lake Run","Sports"]]);
});
test("Texas A&M dated Lake Walk Run Club source occurrence is categorized as Clubs", () => {
  const imported = normalizeTexasAmLiveWhalePayload([{...row,id:306,title:"Lake Walk Run Club",location_title:"Lake Walk",date_iso:"2026-12-18T06:30:00-06:00"}],startsAt,endsAt);
  assert.equal(imported[0]?.category,"Clubs");
  assert.equal(imported[0]?.eventStartAt,"2026-12-18T12:30:00.000Z");
  assert.equal(imported[0]?.organizationId,undefined);
});
