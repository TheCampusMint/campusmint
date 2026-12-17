import { classifyStoredCampusListing, isTexasAmCalendarListing } from "./listingQuality.ts";
import { sharedEventText } from "./publicEventShare.ts";

type Row = {
  title?: unknown; brief_description?: unknown; campus_id?: unknown; city?: unknown;
  starts_at?: unknown; ends_at?: unknown; address?: unknown; location_name?: unknown;
  audience?: unknown; organizer?: unknown; source_kind?: unknown; source_url?: unknown;
  author_user_id?: unknown; author_brand_id?: unknown; is_campus_mint_system_post?: unknown;
  verified_at?: unknown;
};
const str = (value: unknown) => typeof value === "string" ? value : "";
const normalize = (value: unknown) => sharedEventText(str(value), 500).normalize("NFKC")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const galleryReopens = Date.parse("2027-01-21T06:00:00Z");
const galleryClosed = Date.parse("2026-12-13T06:00:00Z");

function curated(row: Row, original: string) {
  const start = Date.parse(str(row.starts_at));
  if (/^here for good celebrating 150 years of texas a (?:amp )?m(?: university)?$/.test(original)
      && start >= Date.parse("2026-10-02T05:00:00Z") && start < Date.parse("2027-05-17T05:00:00Z")) {
    return { title: "Texas A&M’s 150th Anniversary Exhibit",
      brief_description: "Explore 150 years of Aggie history through archival photos, films and artifacts, including an 1889 Aggie Ring. At Wayne Stark Galleries through May 16.",
      key: "anniversary-exhibit-2026-27", skip: start >= galleryClosed && start < galleryReopens };
  }
  if (original.startsWith("scona 72 rules of the game ") && start >= Date.parse("2027-02-10T06:00:00Z") && start < Date.parse("2027-02-14T06:00:00Z")) {
    return { title: "SCONA: U.S. Foreign Policy Conference",
      brief_description: "Hear from speakers and join student roundtables about how the U.S. responds to shifts in global power. Feb. 10–13 at the Memorial Student Center.",
      key: "scona-72-conference", skip: false };
  }
  if (original === "international strategic crisis negotiation exercise iscne"
      && start >= Date.parse("2027-02-09T06:00:00Z") && start < Date.parse("2027-02-11T06:00:00Z")) {
    return { title: "Student Diplomacy Simulation",
      brief_description: "Take on the role of a country or other actor and negotiate a response to a simulated international crisis. Feb. 9–10 at the Memorial Student Center.",
      key: "scona-72-simulation", skip: false };
  }
  if (/^sales career fair(?: in person)?$/.test(original)
      && start >= Date.parse("2027-02-10T06:00:00Z") && start < Date.parse("2027-02-11T06:00:00Z")) {
    return { title: "Sales Career Fair",
      brief_description: "Meet recruiters hiring for sales internships and full-time jobs in the MSC Bethancourt Ballroom. Open to current and former A&M students; no preregistration. Business professional dress.",
      key: "sales-career-fair-feb-2027", skip: false };
  }
  return null;
}

function trustedImport(row: Row) {
  return row.is_campus_mint_system_post === true && row.author_user_id === null &&
    row.author_brand_id === null && Number.isFinite(Date.parse(str(row.verified_at))) && isTexasAmCalendarListing(row);
}

/** A presentation layer, not a deletion: occurrence IDs and all underlying rows stay intact. */
export function officialFeedPresentation<T extends Row>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.flatMap((row): T[] => {
    if (!trustedImport(row)) return [row];
    if (classifyStoredCampusListing(row).decision !== "publish") return [];
    const original = normalize(row.title);
    const edited = row.campus_id === "tamu" ? curated(row, original) : null;
    if (edited?.skip) return [];
    const title = edited?.title ?? sharedEventText(str(row.title), 160);
    const summary = edited?.brief_description ?? sharedEventText(str(row.brief_description), 600)
      .replace(/https?:\/\/[^\s<>]+/gi, "").replace(/\s+/g, " ").trim();
    const summaryKey = normalize(summary);
    const titleKey = normalize(title);
    if (!titleKey || !summaryKey || summaryKey === titleKey || !/\p{L}{2,}/u.test(summary)) return [];
    const place = normalize(row.location_name) || normalize(row.address);
    const locality = normalize(row.city);
    const source = new URL(str(row.source_url));
    // Generic grouping requires matching content, site, venue, audience and
    // organizer. Similar titles alone are not evidence of the same event.
    const key = edited ? JSON.stringify([row.campus_id, edited.key, normalize(row.audience)])
      : place && locality ? JSON.stringify([row.campus_id, locality, place, source.hostname,
          titleKey, summaryKey, normalize(row.audience), normalize(row.organizer)]) : null;
    if (key && seen.has(key)) return [];
    if (key) seen.add(key);
    return [{ ...row, title, brief_description: summary }];
  });
}
