import assert from "node:assert/strict";
import test from "node:test";
import { forecastChoice } from "../lib/discovery/weatherChoices.ts";

const now = Date.parse("2026-12-17T20:10:00Z");
const expiry = Date.parse("2026-12-17T21:00:00Z");
const period = (shortForecast, temperature, temperatureUnit = "F") => ({
  startTime: "2026-12-17T20:00:00Z",
  endTime: "2026-12-17T21:00:00Z",
  shortForecast, temperature, temperatureUnit,
});
test("wet or cold weather favors indoors", () => {
  for (const item of [period("Chance Rain Showers", 63), period("Sunny", 40), period("Sunny", 2, "C"), period("Sleet", 48)]) {
    assert.deepEqual(forecastChoice([item], now), { preference: "indoor", validUntil: expiry });
  }
});
test("dry mild weather favors outdoors", () => {
  assert.deepEqual(forecastChoice([period("Partly Cloudy", 64)], now), { preference: "outdoor", validUntil: expiry });
});
test("expired, uncertain, or extreme forecast does not steer the feed", () => {
  assert.equal(forecastChoice([period("Sunny", 62)], expiry), null);
  assert.equal(forecastChoice([period("Fog", 58)], now), null);
  assert.equal(forecastChoice([period("Sunny", 98)], now), null);
});
