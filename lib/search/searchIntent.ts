import type { Event } from "../../types/event.ts";
import type { UnifiedSearchCategory } from "./unifiedSearch.ts";

const normalized = (query: string) => query.trim().toLowerCase().replace(/\s+/g, " ");
export function knownSearchIntent(query: string): UnifiedSearchCategory | null {
  const value = normalized(query);
  if (/^(?:food|dining|restaurants?|caf[eé]s?|coffee(?: shops?)?|places to eat)$/.test(value)) return "food";
  if (/^(?:events?|outdoors?|outside|indoors?|inside|what(?:’|')?s happening)$/.test(value)) return "events";
  return null;
}
export function venueSearchIntent(query: string): "indoor" | "outdoor" | null {
  const value = normalized(query);
  return /^(?:outdoors?|outside)$/.test(value) ? "outdoor" : /^(?:indoors?|inside)$/.test(value) ? "indoor" : null;
}
export function foodSearchIntent(query: string): "Cafes" | "All" | null {
  if (knownSearchIntent(query) !== "food") return null;
  return /^(?:caf[eé]s?|coffee(?: shops?)?)$/.test(normalized(query)) ? "Cafes" : "All";
}
export function matchesSearchVenue(event: Pick<Event, "venueSetting">, query: string) {
  const venue = venueSearchIntent(query);
  return !venue || event.venueSetting === venue;
}
