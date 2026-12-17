import test from "node:test";
import assert from "node:assert/strict";
import { groupOfficialUpcomingEvents } from "../lib/events/officialGrouping.ts";
function row(id, title, timestamp, page = "opas-presents-waitress", patch = {}) {
  return {
    event: { id, title, eventStartAt: timestamp, systemGenerated: true, campus: "tamu", sourceTrust: "verified_source",
      source: {sourceType:"university",sourceTitle:"Texas A&M University Events Calendar",verifiedAt:"2026-12-01",sourceUrl:`https://calendar.tamu.edu/live/events/38298${id}-${page}`}, ...patch },
    href: `https://calendar.tamu.edu/live/events/38298${id}-${page}`,
  };
}
test("group official OPAS show titles while keeping both Waitress time slots individually clickable", () => {
  const waitA = row(1,"OPAS presents WAITRESS","2027-01-10T17:30:00Z");
  const waitB = row(2,"OPAS Presents: Waitress","2027-01-11T01:30:00Z");
  const clue = row(3,"OPAS presents CLUE","2027-01-15T01:00:00Z","opas-presents-clue");
  const kodo = row(4,"OPAS presents KODO","2027-01-20T01:00:00Z","opas-presents-kodo");
  const shucked = row(5,"OPAS presents SHUCKED","2027-01-25T01:00:00Z","opas-presents-shucked");
  const unrelated = row(6,"Arts lecture","2027-02-01T00:00:00Z","arts-lecture");
  const cards = groupOfficialUpcomingEvents([unrelated, clue, waitB, kodo, shucked, waitA]);
  assert.deepEqual(cards.map(c=>c.kind),["event","group"]);
  assert.deepEqual(cards[1].rows.map(r=>r.event.id),[1,2,3,4,5]);
  assert.deepEqual(groupOfficialUpcomingEvents([waitA]), [{kind:"event",row:waitA}]);
});
test("user and brand rows, unrelated mentions and host lookalikes cannot join the group", () => {
  const good=row(1,"OPAS Presents: WAITRESS","2027-01-10T17:30:00Z");
  const second=row(2,"OPAS Presents: CLUE","2027-01-11T17:30:00Z");
  assert.equal(groupOfficialUpcomingEvents([good, second])[0].title,"OPAS events");
  assert.equal(groupOfficialUpcomingEvents([second,{...good,href:good.href.replace(".edu",".edu.example.org")}]).length,2);
  for (const patch of [{authorUserId:"user"},{authorBrandId:"brand"},{title:"Lecture about OPAS presents WAITRESS"},{campus:"uh"},{systemGenerated:false}])
    assert.equal(groupOfficialUpcomingEvents([second,{...good,event:{...good.event,...patch}}]).length,2);
});

test("verified named organizers group distinct events, but different locality and generic calendars do not", () => {
  const a=row(1,"Holiday Market","2027-01-10T17:30:00Z","holiday-market",{organizer:"Lake Walk",city:"Bryan"});
  const b=row(2,"Coffee Tasting","2027-01-11T17:30:00Z","coffee-tasting",{organizer:"Lake Walk",city:"Bryan"});
  const c=row(3,"Garden Tour","2027-01-11T17:30:00Z","garden-tour",{organizer:"Lake Walk",city:"Austin"});
  assert.deepEqual(groupOfficialUpcomingEvents([a,b,c]).map(item=>item.kind),["group","event"]);
  assert.equal(groupOfficialUpcomingEvents([a,b])[0].title,"Lake Walk events");
  for (const organizer of ["Main University Calendar","Texas A&M University","Unknown","Campus events"])
    assert.equal(groupOfficialUpcomingEvents([a,b].map(x=>({...x,event:{...x.event,organizer}}))).length,2);
});

test("same normalized title, venue and source may group only multiple scheduled time slots", () => {
  const a=row(1,"Winter Movie","2027-01-10T17:30:00Z","winter-movie",{organizer:"Main University Calendar",location:"Gallery A"});
  const b=row(2,"Winter Movie!","2027-01-11T17:30:00Z","winter-movie",{organizer:"Main University Calendar",location:"Gallery A"});
  assert.equal(groupOfficialUpcomingEvents([a,b])[0].kind,"group");
  assert.equal(groupOfficialUpcomingEvents([a,{...b,event:{...b.event,eventStartAt:a.event.eventStartAt}}]).length,2);
  assert.equal(groupOfficialUpcomingEvents([a,{...b,event:{...b.event,location:"Gallery B"}}]).length,2);
  assert.equal(groupOfficialUpcomingEvents([a,{...b,event:{...b.event,title:"Winter Movie Special"}}]).length,2);
});
