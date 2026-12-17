"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { NearbyDiscovery } from "@/components/discovery/NearbyDiscovery";
import { useEventSearch } from "@/hooks/useEventSearch";
import { knownSearchIntent, matchesSearchVenue, venueSearchIntent } from "@/lib/search/searchIntent";
import { useNearbyLocation } from "@/hooks/useNearbyLocation";
import { QuickSellModal } from "@/components/marketplace/QuickSellModal";
import { useCampusPreview } from "@/components/developer/CampusPreviewContext";
import { CalendarIcon, FoodIcon, SearchIcon, SellIcon } from "@/components/icons/CampusIcons";
import { MarketplaceRestricted } from "@/components/marketplace/MarketplaceRestricted";
import { SearchDiscoveryResults } from "@/components/search/SearchDiscoveryResults";
import { SearchResultDetails } from "@/components/search/SearchResultDetails";
import { getCampusNetworkForUniversity } from "@/data/campusNetworks";
import { diningLocations } from "@/data/discovery/dining";
import { getAccountConfiguredUniversityId, type UniversityTheme } from "@/data/universities";
import type { EventMomentsState } from "@/hooks/useEventMoments";
import type { useMarketplace } from "@/hooks/useMarketplace";
import type { MintzState } from "@/hooks/useMintz";
import type { OrganizationsState } from "@/hooks/useOrganizations";
import type { ProfilesState } from "@/hooks/useProfiles";
import { rankEventContent } from "@/lib/content/eventRanking";
import { formatSharedEventTime } from "@/lib/events/publicEventShare";
import { isUpcomingDiscoverableEvent } from "@/lib/events/systemEventIngestion";
import { canViewMarketplace, type MarketplacePermissionMode } from "@/lib/marketplacePermissions";
import { filterUnifiedSearchCandidates, isUnifiedSearchCandidateVisible, getAnchoredSearchScrollY, openUnifiedSearchDetail, setUnifiedSearchCategory, type UnifiedSearchAccess, type UnifiedSearchCandidate, type UnifiedSearchCategory, type UnifiedSearchState } from "@/lib/search/unifiedSearch";
import type { CampusMintUser } from "@/types/profile";
import type { Story } from "@/types/story";
import type { TemporaryUser } from "@/types/user";
import type { Event } from "@/types/event";

type MarketplaceState = ReturnType<typeof useMarketplace>;
const categoryOptions: { id: UnifiedSearchCategory; label: string; icon: ReactNode; description: string }[] = [
  { id: "food", label: "Food", icon: <FoodIcon />, description: "Places to eat" },
  { id: "events", label: "Events", icon: <CalendarIcon />, description: "What’s happening" },
  { id: "marketplace", label: "Sell", icon: <SellIcon />, description: "Buy and sell nearby" },
];
const searchPlaceholders: Record<UnifiedSearchCategory, string> = { food: "Search food and dining…", events: "Search nearby events…", marketplace: "Search items to buy or sell…" };
const searchText = (values: Array<string | null | undefined>) => values.filter(Boolean).join(" ").toLocaleLowerCase();

type Props = {
  viewer: CampusMintUser; user: TemporaryUser; theme: UniversityTheme; profiles: ProfilesState; mintz: MintzState;
  eventMoments: EventMomentsState; marketplace: MarketplaceState; marketplacePermissionMode: MarketplacePermissionMode;
  events: Event[];
  organizations: OrganizationsState; stories: Story[]; searchState: UnifiedSearchState;
  onSearchStateChange: (state: UnifiedSearchState) => void; onOpenDirectMint: (userId: string) => void; onLogout: () => void;
  autoFocus?: boolean;
};

export function GlobalSearchSkeleton(props: Props) {
  const { viewer, user, theme, profiles, mintz, eventMoments, events, marketplace, marketplacePermissionMode, organizations, stories, searchState, onSearchStateChange, onOpenDirectMint, onLogout, autoFocus = false } = props;
  const [sellOpen, setSellOpen] = useState(false);
  const nearby = useNearbyLocation(theme, viewer.account.id);
  const setMarketplaceOrigin = marketplace.setNearbyOrigin;
  useEffect(() => { setMarketplaceOrigin(nearby.origin); }, [setMarketplaceOrigin, nearby.origin]);
  const preview = useCampusPreview();
  const controlsAnchorRef = useRef<HTMLDivElement>(null); const pendingAnchorYRef = useRef<number | null>(null);
  const configuredUniversityId = getAccountConfiguredUniversityId(viewer.account);
  const typedEventQuery = searchState.category === "events" ? searchState.query.trim() : "";
  const genericEvents = /^(?:events?|what(?:’|')?s happening)$/i.test(typedEventQuery);
  const eventQuery = genericEvents ? "" : typedEventQuery;
  const remote = useEventSearch(eventQuery, viewer.account.id, configuredUniversityId, preview ? configuredUniversityId : null);
  const remoteIds = useMemo(() => new Set(remote.events?.map(event => event.id)), [remote.events]);
  const combinedEvents = useMemo(() => {
    const known = new Map(events.map(item => [item.id, item]));
    remote.events?.forEach(item => known.set(item.id, item));
    return [...known.values()];
  }, [events, remote.events]);
  const campusNetworkId = configuredUniversityId ? getCampusNetworkForUniversity(configuredUniversityId)?.id ?? null : null;
  const marketplaceAllowed = canViewMarketplace(user, marketplacePermissionMode);
  const access: UnifiedSearchAccess = { configuredUniversityId, accessibleCampusIds: theme.accessibleCampuses, campusNetworkId, blockedUserIds: [], marketplaceAllowed };

  const candidates = useMemo<UnifiedSearchCandidate[]>(() => {
    const food: UnifiedSearchCandidate[] = diningLocations.filter((item) => !item.source.isDevelopment).map((item) => ({ id: item.id, title: item.name, subtitle: item.area, category: "food", typeLabel: "Food", detail: { kind: "food", id: item.id }, scope: { kind: "universities", universityIds: item.accessibleUniversityIds }, searchText: searchText([item.name, item.area, item.address, item.description, ...item.categories]) }));
    const eventCandidates: UnifiedSearchCandidate[] = rankEventContent(combinedEvents.filter((event) => event.status !== "completed" && isUpcomingDiscoverableEvent(event, eventMoments.currentTime) && matchesSearchVenue(event, eventQuery)), eventMoments.currentTime).map((event) => ({ id: event.id, title: event.title, subtitle: `${event.date} · ${event.location}`, category: "events", typeLabel: "Event", detail: { kind: "event", id: event.id }, scope: { kind: "campus", campusId: event.campus }, searchText: searchText([event.title, event.description, event.category, event.location, event.organizer, event.venueSetting]) }));
    const sell: UnifiedSearchCandidate[] = marketplace.listings.filter((listing) => (listing.status === "active" || listing.sellerId === marketplace.currentUserId) && !marketplace.blockedSellerIds.includes(listing.sellerId)).map((listing) => ({ id: listing.id, title: listing.title, subtitle: `$${listing.askingPrice.toFixed(2)} · ${listing.description}`, category: "marketplace", typeLabel: "Sell", detail: { kind: "marketplace", id: listing.id }, scope: { kind: "campus_network", campusNetworkId: listing.campusNetworkId }, searchText: searchText([listing.title, listing.brand, listing.description, listing.category, listing.condition, listing.pickupArea]) }));
    return [...food, ...eventCandidates, ...sell];
  }, [eventMoments.currentTime, combinedEvents, eventQuery, marketplace.blockedSellerIds, marketplace.listings, marketplace.currentUserId]);
  const queryIsVenue = venueSearchIntent(eventQuery) !== null;
  const filtered = searchState.category === "events" && eventQuery
    ? candidates.filter(candidate => candidate.category === "events" && isUnifiedSearchCandidateVisible(candidate, access) &&
        (queryIsVenue || remoteIds.has(candidate.id) || candidate.searchText.includes(eventQuery.toLowerCase().replace(/\s+/g, " "))))
    : filterUnifiedSearchCandidates(candidates, searchState, access);

  const renderedEventIds = new Set(filtered.map(candidate => candidate.id));
  const matchedPosts = (remote.mintz ?? []).filter(mint => {
    if (profiles.isBlocked(mint.authorId)) return false;
    if (mint.expiresAt && !(Date.parse(mint.expiresAt) > eventMoments.currentTime)) return false;
    const linked = mint.eventData?.eventId;
    if (linked && renderedEventIds.has(linked)) return false;
    if (queryIsVenue) return !!linked && combinedEvents.some(event => event.id === linked && matchesSearchVenue(event, eventQuery));
    return true;
  });

  useLayoutEffect(() => {
    const previousAnchorY = pendingAnchorYRef.current; const anchor = controlsAnchorRef.current; pendingAnchorYRef.current = null;
    if (previousAnchorY === null || !anchor) return;
    const scrollContainer = anchor.closest<HTMLElement>("[data-search-scroll-container]");
    const currentScrollY = scrollContainer?.scrollTop ?? window.scrollY;
    const nextScrollY = getAnchoredSearchScrollY({ currentScrollY, previousAnchorY, nextAnchorY: anchor.getBoundingClientRect().top });
    if (Math.abs(nextScrollY - currentScrollY) > .5) (scrollContainer ?? window).scrollTo({ top: nextScrollY, behavior: "auto" });
  }, [searchState.category]);

  function selectCategory(category: UnifiedSearchCategory) {
    if (category === searchState.category) return;
    pendingAnchorYRef.current = controlsAnchorRef.current?.getBoundingClientRect().top ?? null;
    onSearchStateChange(setUnifiedSearchCategory(searchState, category));
  }

  return <div className="space-y-5"><div ref={controlsAnchorRef} className="space-y-5" data-search-controls-anchor>
    <label className="cm-search-expand relative block"><span className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--app-text-secondary)]"><SearchIcon /></span><span className="sr-only">Search {searchState.category === "marketplace" ? "Sell" : searchState.category}</span><input data-initial-focus autoFocus={autoFocus} value={searchState.query} onChange={(event) => {
      const query = event.target.value;
      const category = knownSearchIntent(query) ?? searchState.category;
      onSearchStateChange({ ...searchState, category, query, history: [] });
    }} maxLength={100} placeholder={searchPlaceholders[searchState.category]} className="w-full rounded-3xl bg-[var(--app-surface)] py-4 pl-12 pr-4 text-base text-[var(--app-text-primary)] outline-none placeholder:text-[var(--app-text-secondary)] focus:ring-2 focus:ring-[var(--app-accent)]"/></label>
    <div className="grid grid-cols-3 gap-2 sm:gap-3">{categoryOptions.map((option) => { const selected = searchState.category === option.id; return <button key={option.id} type="button" aria-pressed={selected} onClick={() => selectCategory(option.id)} className="interactive-pop min-h-[104px] rounded-3xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 sm:p-4" style={selected ? { backgroundColor: "var(--app-discovery-soft)", color: "var(--app-discovery)", outlineColor: "var(--app-discovery)" } : { backgroundColor: "var(--app-surface)", borderColor: "var(--app-border)", color: "var(--app-text-primary)", outlineColor: "var(--app-accent)" }}><div className="flex items-start justify-between gap-2"><span className="block h-6 w-6" aria-hidden="true">{option.icon}</span></div><strong className="mt-3 block text-sm font-black">{option.label}</strong></button>; })}</div>
  </div>
  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--app-text-secondary)]"><span>{nearby.label}{nearby.error ? ` · ${nearby.error}` : ""}</span><button type="button" onClick={nearby.request} className="rounded-full px-2 py-2 text-[var(--app-accent)]">Use my location</button></div>
  {searchState.category === "marketplace" && marketplaceAllowed && configuredUniversityId && <div className="flex items-center justify-between gap-3"><p className="text-xs text-[var(--app-text-secondary)]">Your area</p><button type="button" disabled={preview} onClick={() => setSellOpen(true)} className="flex items-center gap-2 rounded-full px-2 py-2 text-sm font-semibold text-[var(--app-accent)] disabled:opacity-40"><span aria-hidden="true" className="text-xl">+</span> Post item</button></div>}
  {searchState.category === "marketplace" && marketplace.loadError && !preview && <p role="status" className="text-sm text-[var(--app-text-secondary)]">{marketplace.loadError} <button type="button" className="rounded-full px-2 text-[var(--app-accent)]" onClick={() => void marketplace.refresh()}>Retry</button></p>}
  {sellOpen && configuredUniversityId && <QuickSellModal areaLabel={nearby.label} onClose={() => setSellOpen(false)} onPublish={async (input, requestId) => { if (preview) throw new Error("Switch back to your campus to post."); await marketplace.publishListing({ ...input, nearbyLocation: input.shareNearbyArea ? nearby.origin : undefined }, configuredUniversityId, requestId); onSearchStateChange({ ...searchState, query: "", history: [] }); }}/>}
  <div key={searchState.category} className="cm-content-swap">
    {searchState.category === "food" || (searchState.category === "events" && !eventQuery) ? <NearbyDiscovery sessionKey={viewer.account.id} kind={searchState.category} origin={nearby.origin} revision={nearby.revision} query={genericEvents ? "" : searchState.query}/>
      : !configuredUniversityId ? <div className="rounded-3xl border border-dashed border-[var(--app-border)] bg-[var(--app-surface)] p-8 text-center"><h2 className="font-black">Not available here yet</h2></div>
      : searchState.category === "marketplace" && !marketplaceAllowed ? <MarketplaceRestricted user={user} theme={theme}/>
      : <>
        {remote.loading && <p role="status" className="mb-3 px-1 text-sm text-[var(--app-text-secondary)]">Searching published campus events…</p>}
        {remote.error && <p role="status" className="mb-3 px-1 text-sm text-[var(--app-text-secondary)]">{remote.error} {(filtered.length > 0 || matchedPosts.length > 0) && "Showing matches already available."} <button type="button" onClick={remote.retry} className="min-h-11 px-2 font-semibold text-[var(--app-accent)]">Retry</button></p>}
        {(!eventQuery || (!remote.loading && !remote.error && matchedPosts.length === 0) || filtered.length > 0) &&
          <SearchDiscoveryResults state={searchState} candidates={filtered} theme={theme} eventMoments={eventMoments} events={combinedEvents} marketplace={marketplace} viewerId={viewer.account.id} onOpen={(detail) => onSearchStateChange(openUnifiedSearchDetail(searchState, detail))}/>}
        {eventQuery && matchedPosts.length > 0 && <section className="my-4 space-y-3" aria-label="Published event posts">
          <h2 className="px-1 text-lg font-black text-[var(--app-text-primary)]">Event posts</h2>
          {matchedPosts.map(mint => {
            const event = mint.eventData;
            const canonical = combinedEvents.find(item => item.id === event?.eventId);
            const title = canonical?.title || event?.title?.trim() || mint.caption?.trim().slice(0, 100) || "Event post";
            const date = formatSharedEventTime(canonical?.eventStartAt ?? event?.eventStartAt ?? undefined, canonical?.timeZone ?? event?.timeZone ?? undefined);
            const location = canonical?.location || event?.location?.label || mint.location?.label;
            return <details key={mint.id} className="rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3">
              <summary className="min-h-11 cursor-pointer py-2 font-bold">{title}</summary>
              {(date || location) && <p className="text-sm text-[var(--app-text-secondary)]">{[date, location].filter(Boolean).join(" · ")}</p>}
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{event?.description || mint.caption}</p>
              {mint.privacy === "public" && /^[a-f0-9-]{36}$/i.test(mint.id) && <a className="mt-2 inline-flex min-h-11 items-center underline" href={`/mint/${encodeURIComponent(mint.id)}`}>Open public post</a>}
            </details>;
          })}
        </section>}
        {eventQuery && <NearbyDiscovery sessionKey={viewer.account.id} kind="events" origin={nearby.origin} revision={nearby.revision}
          query={eventQuery} excludeEventIds={renderedEventIds} supplemental />}
      </>}
  </div>
  <SearchResultDetails state={searchState} onStateChange={onSearchStateChange} viewer={viewer} user={user} configuredUniversityId={configuredUniversityId} theme={theme} profiles={profiles} mintz={mintz} eventMoments={eventMoments} events={combinedEvents} marketplace={marketplace} marketplacePermissionMode={marketplacePermissionMode} organizations={organizations} stories={stories} onOpenDirectMint={onOpenDirectMint} onLogout={onLogout}/>
  </div>;
}
