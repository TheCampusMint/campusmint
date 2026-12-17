export const catalogSearchLimit = 40;
export type CatalogSearch = { intent: "outdoors" | "food" | "text"; terms: string[] };
const columns = ["title","brief_description","location_name","address","city","organizer","category"] as const;

export function parseCatalogSearch(query: string | null): CatalogSearch | null {
  if (query === null || query.length > 96) return null;
  const terms = query.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!terms.length || terms.length > 6 || terms.some(term => term.length > 36)) return null;
  const normalized = terms.join(" ");
  if (["outdoors","outdoor","outside","outdoor events"].includes(normalized)) return {intent:"outdoors",terms};
  if (["food","restaurant","restaurants","cafe","cafes","café","cafés","food trucks"].includes(normalized)) return {intent:"food",terms};
  return {intent:"text",terms};
}

export function catalogTextFilter(term: string) {
  if (!/^[\p{L}\p{N}]{1,36}$/u.test(term)) throw new RangeError("Invalid search term");
  return columns.map(column=>column+".ilike.*"+term+"*").join(",");
}

export function activeSearchEvent(start: string | null, end: string | null, now: number) {
  return Date.parse(end ?? start ?? "") > now;
}
