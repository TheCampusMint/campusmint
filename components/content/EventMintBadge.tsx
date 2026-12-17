import { getEventTimingStatus } from "@/lib/content/eventTiming";

type EventMintBadgeProps = {
  eventStartAt: string | null;
  eventEndAt?: string | null;
  currentTime: number;
  timeZone?: string | null;
  contextLabel?: string;
};

export function EventMintBadge({ eventStartAt, eventEndAt, currentTime, timeZone, contextLabel = "Event" }: EventMintBadgeProps) {
  const timing = getEventTimingStatus(eventStartAt, eventEndAt, currentTime, timeZone);
  const showTimingLabel = timing.label !== "EVENT";
  const badgeClassName = "inline-flex rounded-full border px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.12em]";

  return (
    <div className="inline-flex items-center gap-2" data-event-status={timing.status} aria-label={`${contextLabel} ${showTimingLabel ? timing.label : ""}`.trim()} title={timing.secondaryLabel ?? undefined}>
      <span className={badgeClassName} style={{ backgroundColor: "var(--app-accent-soft)", borderColor: "var(--app-border)", color: "var(--app-text-primary)" }}>{contextLabel}</span>
      {showTimingLabel && <span className={badgeClassName} style={{ backgroundColor: timing.status === "live" || timing.status === "ending_soon" ? "var(--app-urgent-soft)" : "var(--app-accent-soft)", borderColor: "var(--app-border)", color: timing.status === "live" || timing.status === "ending_soon" ? "var(--app-urgent)" : "var(--app-text-primary)" }}>{timing.label}</span>}
    </div>
  );
}
