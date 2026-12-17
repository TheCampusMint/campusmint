import type { ReactNode } from "react";

import { MintLeafIcon } from "@/components/icons/MintLeafIcon";
import { BellIcon, SearchIcon } from "@/components/icons/CampusIcons";
import type { FloatingSurfaceOrigin } from "@/lib/motion/interaction";

export type WebFeedSort = "recommended" | "cost" | "radius";

type TopUtilityBarProps = {
  locationTitle: string;
  sort: WebFeedSort;
  onSort: (sort: WebFeedSort) => void;
  developerControls?: ReactNode;
  developerControlsOpen?: boolean;
  onToggleDeveloperControls?: () => void;
  campusPreviewLabel?: string;
  onExitCampusPreview?: () => void;
  hidden?: boolean;
  compact?: boolean;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: (origin: FloatingSurfaceOrigin) => void;
  unreadNotificationCount?: number;
};

export function TopUtilityBar({
  locationTitle,
  sort,
  onSort,
  developerControls,
  developerControlsOpen = false,
  onToggleDeveloperControls,
  campusPreviewLabel,
  onExitCampusPreview,
  hidden = false,
  compact = false,
  onOpenSettings,
  onOpenSearch,
  onOpenNotifications,
  unreadNotificationCount = 0,
}: TopUtilityBarProps) {
  return (
    <header
      aria-hidden={hidden}
      inert={hidden}
      data-phone-toolbar
      className={
        `sticky top-0 z-40 backdrop-blur-xl ` +
        `transition-[max-height,transform,opacity,background-color] duration-[300ms] ease-[cubic-bezier(.16,1,.3,1)] ` +
        (
          hidden
            ? "pointer-events-none max-h-0 overflow-hidden -translate-y-full opacity-0"
            : "max-h-96 translate-y-0 opacity-100"
        )
      }
      style={{
        background:
          "linear-gradient(180deg, color-mix(in srgb, var(--app-surface) 86%, transparent) 0%, color-mix(in srgb, var(--app-surface) 68%, transparent) 72%, color-mix(in srgb, var(--app-background) 54%, transparent) 100%)",
        WebkitBackdropFilter: "blur(18px) saturate(1.22)",
      }}
    >
      <div
        className={`grid min-h-14 grid-cols-[88px_minmax(0,1fr)_88px] items-center gap-1 px-2 ${compact ? "py-0" : "py-1"}`}
      >
        <div className="flex items-center" data-header-group="settings-notifications">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings"
            className="cm-phone-header-control interactive-pop grid size-11 place-items-center rounded-full border-0 text-[var(--app-accent)] focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              outlineColor: "var(--app-accent)",
              perspective: "180px",
            }}
          >
            <span className="flex h-6 w-6 items-center justify-center [&>svg]:h-6 [&>svg]:w-6">
              <MintLeafIcon />
            </span>
          </button>

          <button
            type="button"
            aria-label="Open notifications"
            title="Notifications"
            onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              onOpenNotifications({
                x: bounds.left + bounds.width / 2,
                y: bounds.top + bounds.height / 2,
                bottom: bounds.bottom,
              });
            }}
            className="cm-phone-header-control interactive-pop relative grid size-11 place-items-center rounded-full border-0 text-[var(--app-accent)] focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ outlineColor: "var(--app-accent)" }}
          >
            <span className="h-[19px] w-[19px]" aria-hidden="true"><BellIcon /></span>
            {unreadNotificationCount > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--app-personal)] px-1 text-[8px] font-black leading-none text-[var(--app-personal-contrast)]" aria-label={`${unreadNotificationCount} unread notifications`}>
                {unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}
              </span>
            )}
          </button>
        </div>

        <div className="min-w-0 text-center">
          <span title={locationTitle} className="inline-block max-w-full truncate rounded-full bg-[var(--app-surface)] px-3 py-1.5 text-xs font-black text-[var(--app-text-primary)] shadow-sm">{locationTitle}</span>
        </div>

        <div className="flex items-center justify-end" data-header-group="search-sort">
          <button
            type="button"
            aria-label="Open Search"
            title="Search"
            onClick={onOpenSearch}
            className="cm-phone-header-control interactive-pop grid size-11 place-items-center rounded-full border-0 text-[var(--app-accent)] focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{
              outlineColor: "var(--app-accent)",
            }}
          >
            <span className="h-[18px] w-[18px]" aria-hidden="true"><SearchIcon /></span>
          </button>

          <label className="cm-phone-header-control relative grid size-11 place-items-center rounded-full text-[var(--app-accent)] focus-within:outline-2 focus-within:outline-offset-2" title="Sort feed">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 19V5m-4 4 4-4 4 4m4-4v14m-4-4 4 4 4-4"/></svg>
            <select aria-label="Sort feed" value={sort} onChange={event => onSort(event.target.value as WebFeedSort)} className="absolute inset-0 size-full cursor-pointer opacity-0">
              <option value="recommended">Recommended</option><option value="cost">Cost</option><option value="radius">Radius</option>
            </select>
          </label>
        </div>
      </div>

      {developerControls && <button type="button" aria-label="Dev campus preview" aria-expanded={developerControlsOpen}
        aria-controls="campus-preview-controls" onClick={onToggleDeveloperControls}
        className="mx-3 min-h-11 px-2 text-xs font-bold text-[var(--app-accent)]">Dev</button>}
      {developerControls && developerControlsOpen && (
        <div id="campus-preview-controls" className="mx-auto max-w-5xl px-4 pb-3 sm:px-6">
          <div className="flex flex-wrap items-end justify-end gap-3 rounded-2xl bg-[var(--app-surface)] p-3">
            {developerControls}
          </div>

        </div>
      )}
      {campusPreviewLabel && <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 pb-3 pt-1 text-xs sm:px-6" role="status">
        <span className="min-w-0 text-[var(--app-text-secondary)]"><strong className="text-[var(--app-accent)]">Testing {campusPreviewLabel}</strong> · Read only</span>
        <button type="button" onClick={onExitCampusPreview} className="shrink-0 rounded-full px-2 py-1 font-bold text-[var(--app-accent)] focus-visible:outline-2 focus-visible:outline-offset-2">Exit test</button>
      </div>}
    </header>
  );
}
