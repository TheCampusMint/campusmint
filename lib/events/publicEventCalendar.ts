import type { PublicGuestEvent } from "./guestFeed.ts";
import { eventHTTPS, sharedEventText } from "./publicEventShare.ts";

const stamp = (value: string) => {
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString().replace(/[-:]/g, "").replace(".000", "") : null;
};
const field = (value: string, limit: number) => sharedEventText(value, limit).replace(/[\\;,]/g, char => `\\${char}`);
export function publicEventCalendar(event: PublicGuestEvent, issuedAt = new Date().toISOString()) {
  const start = stamp(event.startsAt);
  const end = event.endsAt ? stamp(event.endsAt) : null;
  const created = stamp(issuedAt);
  const source = eventHTTPS(event.sourceUrl);
  if (!start || !created || !source || !/^[a-f\d-]{36}$/i.test(event.id)) return null;
  // Fold at 60 Unicode characters to avoid oversized lines; never split code points.
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Campus Mint//Public event//EN","BEGIN:VEVENT",
    `UID:${event.id}@thecampusmint.com`,`DTSTAMP:${created}`,`DTSTART:${start}`,
    ...(end && end > start ? [`DTEND:${end}`] : []),
    `SUMMARY:${field(event.title,120)}`,`LOCATION:${field(event.address || event.location,160)}`,
    `DESCRIPTION:${field(event.description,240)}`,`URL:${source}`,"END:VEVENT","END:VCALENDAR"];
  const encoder = new TextEncoder();
  const fold = (line: string) => {
    let chunk = "", size = 0, result = "";
    for (const char of line) {
      const length = encoder.encode(char).length;
      if (size + length > 74) { result += `${chunk}\r\n`; chunk = " "; size = 1; }
      chunk += char; size += length;
    }
    return result + chunk;
  };
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
