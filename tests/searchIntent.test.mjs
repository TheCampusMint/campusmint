import { strict as assert } from "node:assert";
import test from "node:test";
import { foodSearchIntent, knownSearchIntent, matchesSearchVenue } from "../lib/search/searchIntent.ts";
test("Food, restaurants, cafés and coffee resolve into actual existing food views", () => {
  for (const value of ["Food", "DINING", "restaurants", "places to eat"]) assert.equal(foodSearchIntent(value), "All");
  for (const value of ["cafe", "Café", "cafés", "coffee shops"]) assert.equal(foodSearchIntent(value), "Cafes");
  assert.equal(knownSearchIntent("restaurant equipment"), null);
});
test("outdoors checks venue setting, never guesses from listing title or absent metadata", () => {
  assert.equal(knownSearchIntent("outdoors"),"events");
  assert.equal(matchesSearchVenue({venueSetting:"outdoor"}, "outdoors"),true);
  assert.equal(matchesSearchVenue({venueSetting:"unknown"}, "outside"),false);
  assert.equal(matchesSearchVenue({title:"Outdoor movie",venueSetting:"indoor"}, "outdoor"),false);
  assert.equal(matchesSearchVenue({venueSetting:"indoor"}, "indoors"),true);
});
