import test from "node:test";
import assert from "node:assert/strict";
import { officialFeedPresentation } from "../lib/events/officialFeedPresentation.ts";
const official = {
  id: "base", title: "Neighborhood Book Swap", brief_description: "Bring a book and trade it for a new read.",
  campus_id: "tamu", city: "College Station", location_name: "Campus library", organizer: "Library",
  audience: "Public", is_campus_mint_system_post: true, author_user_id: null, author_brand_id: null,
  verified_at: "2026-12-17T00:00:00Z", starts_at: "2026-12-18T15:00:00Z",
  source_kind: "university", source_url: "https://calendar.tamu.edu/live/events/1-neighborhood-book-swap"
};
test("repeat venue listings show one card, not one per timestamp", () => {
  const copy = {...official,id:"later",starts_at:"2026-12-19T15:00:00Z"};
  assert.deepEqual(officialFeedPresentation([official,copy]).map(r=>r.id),["base"]);
  assert.equal(officialFeedPresentation([official,{...copy, location_name:"Other campus"},{...copy, audience:"Students only"}]).length,3);
  assert.equal(officialFeedPresentation([official,{...copy, brief_description:"A separate advanced bookbinding workshop."}]).length,2);
});
test("incomplete imports are held back without touching user posts", () => {
  for (const text of ["", "https://mays.tamu.edu/career-fair", "Neighborhood Book Swap"]) {
    assert.equal(officialFeedPresentation([{...official,brief_description:text}]).length,0);
    const userPost={...official,author_user_id:"owner",brief_description:text};
    assert.deepEqual(officialFeedPresentation([userPost]),[userPost]);
  }
});
test("verified examples get clear descriptions and winter closure is respected", () => {
  const exhibit={...official,title:"Here for Good: Celebrating 150 Years of Texas A&M University"};
  const reopening={...exhibit,id:"reopened",starts_at:"2027-01-21T15:00:00Z",brief_description:""};
  const conference={...official,title:"SCONA 72 Rules of the Game: Power, Pressure, and the Pursuit of Stability",id:"scona",starts_at:"2027-02-10T22:00:00Z",brief_description:""};
  const rows=officialFeedPresentation([exhibit,reopening,{...reopening,id:"day2",starts_at:"2027-01-22T15:00:00Z"},conference]);
  assert.deepEqual(rows.map(r=>r.id),["reopened","scona"]);
  assert.match(rows[0].brief_description,/Wayne Stark Galleries/);
  assert.match(rows[1].brief_description,/student roundtables/);
});
