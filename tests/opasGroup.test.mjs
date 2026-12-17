import test from "node:test";
import assert from "node:assert/strict";
import { groupOfficialUpcomingEvents, isOfficialOpasPerformance } from "../lib/events/opasGroup.ts";
function row(id, title, timestamp, page = "opas-presents-waitress", patch = {}) {
  return {
    event: { id, title, eventStartAt: timestamp, systemGenerated: true, campus: "tamu", sourceTrust: "verified_source",
      source: {sourceType:"university",verifiedAt:"2026-12-01"}, ...patch },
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
  assert.deepEqual(cards.map(c=>c.kind),["event","opas"]);
  assert.deepEqual(cards[1].rows.map(r=>r.event.id),[1,2,3,4,5]);
  assert.deepEqual(groupOfficialUpcomingEvents([waitA]), [{kind:"event",row:waitA}]);
});
test("user and brand rows, unrelated mentions and host lookalikes cannot join the group", () => {
  const good=row(1,"OPAS Presents: WAITRESS","2027-01-10T17:30:00Z");
  assert.equal(isOfficialOpasPerformance(good),true);
  assert.equal(isOfficialOpasPerformance({...good,href:good.href.replace(".edu",".edu.example.org")}),false);
  for (const patch of [{authorUserId:"user"},{authorBrandId:"brand"},{title:"Lecture about OPAS presents WAITRESS"},{campus:"uh"},{systemGenerated:false}])
    assert.equal(isOfficialOpasPerformance({...good,event:{...good.event,...patch}}),false);
});
