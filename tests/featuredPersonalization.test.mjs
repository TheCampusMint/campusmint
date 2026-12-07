import test from "node:test";
import assert from "node:assert/strict";
import { featuredTopics, pickFeatured } from "../lib/social/featuredPersonalization.ts";

test("only coarse non-sensitive explicit hashtags become feature topics", () => {
  assert.deepEqual(featuredTopics(["#football", "soccer", "substanceuse", "religion", "location30", "coffee", "#ART"]), ["sports","food","arts"]);
});
test("only approved already-visible posts can match, positive signals expire", () => {
  const now = 1_800_000_000_000;
  const candidates = [
    {id:"unapproved", hashtags:["basketball"]}, {id:"food", hashtags:["coffee"]}, {id:"sports", hashtags:["sports"]},
  ];
  const approved = new Set(["sports", "off-page", "food"]);
  const observed = (days,topics,weight=2) => ({updated_at: new Date(now - days * 86400000).toISOString(), topics, weight});
  assert.equal(pickFeatured(candidates, approved, [observed(0,["sports"]),observed(40,["food"],4)], now), "sports");
  assert.equal(pickFeatured(candidates, approved, [observed(40,["sports"])], now), null);
  assert.equal(pickFeatured(candidates, new Set(["off-page"]), [observed(0,["sports"])], now), null);
  assert.equal(pickFeatured(candidates, approved, [observed(-1,["sports"])], now), null);
});
