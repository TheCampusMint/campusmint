import test from "node:test";
import assert from "node:assert/strict";
import {parseCatalogSearch,catalogTextFilter,activeSearchEvent} from "../lib/events/catalogSearch.ts";
test("natural intents are exact aliases and food descriptors retain text semantics",()=>{
  assert.equal(parseCatalogSearch("Outdoor events").intent,"outdoors");
  assert.equal(parseCatalogSearch("Cafés").intent,"food");
  assert.deepEqual(parseCatalogSearch("Food Science").terms,["food","science"]);
});
test("only safe bounded alphanumeric tokens reach the query filter",()=>{
  assert.equal(parseCatalogSearch("A".repeat(97)),null);
  assert.equal(parseCatalogSearch("(*)"),null);
  assert.throws(()=>catalogTextFilter("two words"),RangeError);
  assert.match(catalogTextFilter("münchen"),/location_name\.ilike\.\*münchen\*/);
  assert.deepEqual(parseCatalogSearch("Reed Arena").terms,["reed","arena"]);
});
test("event search rejects missing, invalid, and ended event times but allows ongoing events",()=>{
  const now=Date.parse("2027-01-02T00:00:00Z");
  assert.equal(activeSearchEvent(null,null,now),false);
  assert.equal(activeSearchEvent("2027-01-01T00:00:00Z",null,now),false);
  assert.equal(activeSearchEvent("2027-01-01T00:00:00Z","2027-01-03T00:00:00Z",now),true);
  assert.equal(activeSearchEvent("2027-01-03T00:00:00Z","bad",now),false);
});
