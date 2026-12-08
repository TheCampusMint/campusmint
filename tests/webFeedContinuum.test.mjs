import test from "node:test";
import assert from "node:assert/strict";
import {
  activeFeedWindow, configuredFeedRegion, growRadius, mergeFeedPage, nextBoundary,
  shouldRequestFeedPage, WEB_FEED_MAX_SCANS,
} from "../lib/social/webFeedContinuum.ts";

test("real feed keeps at most 40 active cards and wakes ten ahead/behind", () => {
  assert.deepEqual(activeFeedWindow(85,160), {start:75,end:96});
  assert.ok(activeFeedWindow(0,160).end <= 40);
  assert.deepEqual(activeFeedWindow(161,160), {start:149,end:160});
});
test("the fifth-from-end page request is bounded and stops at exhaustion", () => {
  assert.equal(shouldRequestFeedPage(14,20,"next",1),false);
  assert.equal(shouldRequestFeedPage(15,20,"next",1),true);
  assert.equal(shouldRequestFeedPage(19,20,null,1),false);
  assert.equal(shouldRequestFeedPage(19,20,"next",WEB_FEED_MAX_SCANS),false);
  assert.equal(shouldRequestFeedPage(0,0,"sparse",2),true);
});
test("known radii expand without fabricated metadata, and pagination never duplicates", () => {
  assert.deepEqual(growRadius([{id:"unknown",dist:null},{id:"far",dist:120},{id:"near",dist:3}], x=>x.dist).map(x=>x.id), ["near","far","unknown"]);
  assert.deepEqual(mergeFeedPage(["a","b"],["a","c","c"],x=>x),["a","b","c"]);
  assert.equal(configuredFeedRegion("provisional"),null);
  assert.equal(configuredFeedRegion("constructor"),null);
});
test("first boundary cues are neutral and require known source and origin", () => {
  const home=configuredFeedRegion("tamu");
  assert.equal(nextBoundary(home,configuredFeedRegion("texas"),new Set()),null);
  assert.equal(nextBoundary(home,configuredFeedRegion("lsu"),new Set()),"state");
  assert.equal(nextBoundary(home,configuredFeedRegion("lsu"),new Set(["state"])),null);
  assert.equal(nextBoundary(home,null,new Set()),null);
  assert.equal(nextBoundary(home,{state:"ON",country:"CA"},new Set()),"country");
});
