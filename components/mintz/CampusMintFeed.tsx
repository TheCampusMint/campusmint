"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useFeedPreferences } from "@/hooks/useFeedPreferences";
import { learnFeedSignals, preferenceScore } from "@/lib/social/feedPreferences";
import type { FeedPersonalizationState } from "@/hooks/useFeedPersonalization";
import { FullscreenVideoViewer } from "@/components/mintz/FullscreenVideoViewer";
import { OfficialUpcomingEvents } from "./OfficialUpcomingEvents";
import { MintFeedList } from "@/components/mintz/MintFeedList";
import { developmentOrganizations } from "@/data/organizations";
import { areDevelopmentFixturesEnabled } from "@/lib/runtime/fixturePolicy";
import { getAccountConfiguredUniversityId, universities, type UniversityTheme } from "@/data/universities";
import { useNearbyLocation } from "@/hooks/useNearbyLocation";
import { useCampusPreview } from "@/components/developer/CampusPreviewContext";
import { distanceMiles } from "@/lib/events/geography";
import { configuredFeedRegion, growRadius } from "@/lib/social/webFeedContinuum";
import type { EventMomentsState } from "@/hooks/useEventMoments";
import type { DirectMintState } from "@/hooks/useDirectMint";
import type { MintzState } from "@/hooks/useMintz";
import type { OrganizationsState } from "@/hooks/useOrganizations";
import type { ProfilesState } from "@/hooks/useProfiles";
import { rankNormalMintFeed } from "@/lib/social/mintFeedRanking";
import { advanceFeedGeneration, applyCurrentPinsToGeneration, createFeedGeneration, flattenFeedGeneration } from "@/lib/social/feedGeneration";
import {
  createMintVideoViewerState,
  getMintVideoViewerReturnScrollY,
  type MintVideoViewerState,
} from "@/lib/social/videoViewerState";
import type { Mint } from "@/types/mint";
import type { CampusMintUser } from "@/types/profile";
import type { Story } from "@/types/story";
import type { WebFeedSort } from "@/components/shell/TopUtilityBar";
import type { Event } from "@/types/event";

type CampusMintFeedProps = {
  viewer: CampusMintUser;
  theme: UniversityTheme;
  profiles: ProfilesState;
  mintz: MintzState;
  organizations: OrganizationsState;
  eventMoments: EventMomentsState;
  events: Event[];
  sort?: WebFeedSort;
  directMint: DirectMintState;
  onCreateStory: (story: Story) => void;
  onOpenProfile: (userId: string) => void;
  onMessageUser: (userId: string) => void;
  onRequestOrganization: (
    organizationId: string,
  ) => void;
  onFeedChromeChange?: (hidden: boolean) => void;
  onRefresh?: () => void;
  reducedMotion?: boolean;
  autoplayVideo?: boolean;
  surfaceActive?: boolean;
  personalization: FeedPersonalizationState;
};

export function CampusMintFeed({
  viewer,
  theme,
  profiles,
  mintz,
  organizations,
  eventMoments,
  events,
  sort = "recommended",
  directMint,
  onCreateStory,
  onOpenProfile,
  onMessageUser,
  onRequestOrganization,
  onFeedChromeChange,
  onRefresh,
  reducedMotion,
  autoplayVideo,
  surfaceActive = true,
  personalization,
}: CampusMintFeedProps) {
  const [notice, setNotice] =
    useState<string | null>(null);
  const [videoViewer, setVideoViewer] =
    useState<MintVideoViewerState | null>(null);

  // Legacy story infrastructure remains available under
  // the hood, but there is no separate Story UI.
  void onCreateStory;
  const allMintz = mintz.mintz;
  const nearby = useNearbyLocation(theme, viewer.account.id);
  const campusPreview = useCampusPreview();
  const origin = nearby.origin;
  const homeCampus = getAccountConfiguredUniversityId(viewer.account);
  const boundaryOrigin = useMemo(() => {
    if (campusPreview || !homeCampus) return null;
    const home = universities[homeCampus];
    if (nearby.isDeviceLocation && distanceMiles(origin, { latitude: home.campusLatitude, longitude: home.campusLongitude }) > 10) return null;
    return configuredFeedRegion(homeCampus);
  }, [campusPreview, homeCampus, nearby.isDeviceLocation, origin]);
  const eventsById = useMemo(() => new Map(events.map(event => [event.id, event])), [events]);
  const sourceForMint = useCallback((mint: Mint) => {
    // A post's university column is an audience/affiliation, not a geotag.
    // Use venue geometry from a matching verified event; never guess location from an author.
    if (mint.isDevelopment || mint.location?.source === "custom" || mint.eventData?.location?.source === "custom") return null;
    const event = mint.eventData?.eventId ? eventsById.get(mint.eventData.eventId) : null;
    if (!event || event.sourceTrust !== "verified_source" || !event.source ||
        !["university","department","city","tourism","venue","trusted_public"].includes(event.source.sourceType) ||
        typeof event.latitude !== "number" || !Number.isFinite(event.latitude) || Math.abs(event.latitude) > 90 ||
        typeof event.longitude !== "number" || !Number.isFinite(event.longitude) || Math.abs(event.longitude) > 180 ||
        !Object.hasOwn(universities, event.campus)) return null;
    const campus = universities[event.campus as keyof typeof universities];
    const coords = { latitude: event.latitude, longitude: event.longitude };
    if (distanceMiles(coords, { latitude: campus.campusLatitude, longitude: campus.campusLongitude }) > 10) return null;
    const region = configuredFeedRegion(event.campus);
    if (!region) return null;
    return { coords, region };
  }, [eventsById]);
  const distanceForMint = useCallback((mint: Mint) => {
    const source = sourceForMint(mint);
    return source && (nearby.isDeviceLocation || homeCampus) ? distanceMiles(origin, source.coords) : null;
  }, [origin, nearby.isDeviceLocation, homeCampus, sourceForMint]);
  const [newNearby, setNewNearby] = useState(false);
  const known = useRef({ ids: new Set<string>(), latest: -Infinity });
  const { fetchFeedPage, feedPage } = mintz;
  const firstPageReady = feedPage !== null;
  useEffect(() => {
    known.current = {
      ids: new Set(allMintz.map(mint => mint.id)),
      latest: Math.max(-Infinity, ...allMintz.map(mint => Date.parse(mint.createdAt) || -Infinity)),
    };
  }, [allMintz]);
  useEffect(() => {
    if (!firstPageReady || !surfaceActive || campusPreview || viewer.account.isDevelopment) return;
    let request: AbortController | null = null;
    const check = async () => {
      if (document.hidden || request) return;
      request = new AbortController();
      const active = request;
      try {
        const result = await fetchFeedPage(active.signal);
        if (!active.signal.aborted && result.mintz.some(item => {
          const distance = distanceForMint(item);
          return !known.current.ids.has(item.id) && Date.parse(item.createdAt) > known.current.latest && distance !== null && distance <= 10;
        })) setNewNearby(true);
      } catch { /* No droplet without a confirmed new, nearby authorized listing. */ }
      finally { if (request === active) request = null; }
    };
    const timer = window.setInterval(() => { void check(); },120_000);
    return () => { window.clearInterval(timer); request?.abort(); };
  }, [firstPageReady, surfaceActive, campusPreview, viewer.account.isDevelopment, fetchFeedPage, distanceForMint]);
  const { observedSince } = personalization;
  const learned = useMemo(() => {
    if (!mintz.collectPersonalizationDwell || !observedSince) return [];
    // Only post-consent signals go to featured recommendations.
    return learnFeedSignals(
      // Topic derivation belongs on the server; do not infer topics from captions in the browser.
      allMintz.map(mint => ({ ...mint, caption: "", hashtags: [] })),
      viewer.account.id,
      mintz.dwellRecords,
      mintz.privateAppreciations.filter(item => item.createdAt >= observedSince),
      mintz.publicEndorsements.filter(item => item.createdAt >= observedSince),
    );
  }, [allMintz, viewer.account.id, observedSince, mintz.collectPersonalizationDwell,
    mintz.dwellRecords, mintz.privateAppreciations, mintz.publicEndorsements]);
  const preferences = useFeedPreferences(viewer.account.id, learned, personalization);
  const feedUsers = useMemo(() => {
    const byId = new Map(
      [...profiles.users, ...mintz.persistedAuthors].map((user) => [user.account.id, user]),
    );
    byId.set(viewer.account.id, viewer);
    return [...byId.values()];
  }, [mintz.persistedAuthors, profiles.users, viewer]);

  const feedState = useMemo(
    () => ({
      viewer,
      preferences: preferences.signals,
      explorationSeed: `${viewer.account.id}:${mintz.refreshGeneration}`,
      users: feedUsers,
      friendships: profiles.friendships,
      follows: profiles.follows,
      blocks: profiles.blocks,
      currentTime: mintz.currentTime,
      organizationMemberships:
        organizations.memberships,
      followedOrganizationIds:
        organizations.followedOrganizationIds,
      organizationDirectory:
        areDevelopmentFixturesEnabled() ? developmentOrganizations : [],
      eventDirectory: events,
      attendingEventIds: eventMoments.rsvps
        .filter(
          (rsvp) =>
            rsvp.userId === viewer.account.id &&
            rsvp.status === "attending",
        )
        .map((rsvp) => rsvp.eventId),
    }),
    [
      mintz.currentTime,
      mintz.refreshGeneration,
      preferences.signals,
      eventMoments.rsvps,
      events,
      organizations.followedOrganizationIds,
      organizations.memberships,
      profiles.blocks,
      profiles.follows,
      profiles.friendships,
      feedUsers,
      viewer,
    ],
  );
  const messageAffinityByUserId = Object.fromEntries(
    feedUsers.map((user) => [user.account.id, directMint.messagesFor(user.account.id).length]),
  );

  const visibleMintz = useMemo(() => {
    return rankNormalMintFeed(allMintz, feedState);
  }, [allMintz, feedState]);

  const feedScope = `${viewer.account.id}:${viewer.account.universityIdentityId ?? viewer.account.universityId}`;
  const [generationState, setGenerationState] = useState(() => ({
    cursor: { feedScope, refreshGeneration: mintz.refreshGeneration, feedRevision: mintz.feedRevision },
    generation: createFeedGeneration({
      eligibleMintz: visibleMintz,
      previousEligibleMintIds: null,
      pins: mintz.pins,
      viewerId: viewer.account.id,
      dwell: [],
      privateAppreciations: [],
      publicEndorsements: [],
      generationId: 0,
      now: new Date(mintz.currentTime).toISOString(),
    }),
  }));
  const nextGenerationState = advanceFeedGeneration(generationState,
    { feedScope, refreshGeneration: mintz.refreshGeneration, feedRevision: mintz.feedRevision }, {
      eligibleMintz: visibleMintz,
      pins: mintz.pins,
      viewerId: viewer.account.id,
      dwell: [],
      privateAppreciations: [],
      publicEndorsements: [],
      now: new Date().toISOString(),
    });
  if (nextGenerationState !== generationState) setGenerationState(nextGenerationState);
  const feedGeneration = nextGenerationState.generation;

  const renderedGeneration = useMemo(
    () => applyCurrentPinsToGeneration(feedGeneration, mintz.pins, viewer.account.id),
    [feedGeneration, mintz.pins, viewer.account.id],
  );
  const appended = feedPage?.appended;
  const generatedMintz = useMemo(() => {
    const byId = new Map(visibleMintz.map(mint => [mint.id, mint]));
    const ordering = flattenFeedGeneration(renderedGeneration);
    const home = new Set(ordering);
    const pins = new Set(renderedGeneration.pinnedMintIds);
    const present = ordering.flatMap(id => { const mint = byId.get(id); return mint ? [mint] : []; });
    const older = (appended ?? []).flatMap(id => { const mint = !home.has(id) && byId.get(id); return mint ? [mint] : []; });
    // Keep pinned entries first, expand nearest known campus bands before distant
    // bands, and never reorder already-opened pages when an older page arrives.
    return [...present.filter(mint => pins.has(mint.id)),
      ...(sort === "radius" ? present.filter(mint => !pins.has(mint.id)).map(mint => ({mint, distance: distanceForMint(mint) ?? Infinity}))
        .sort((a, b) => a.distance === b.distance ? 0 : a.distance - b.distance).map(row => row.mint)
        : growRadius(present.filter(mint => !pins.has(mint.id)), mint => distanceForMint(mint))),
      ...older];
  }, [renderedGeneration, visibleMintz, appended, distanceForMint, sort]);

  const relevantMintIds = useMemo(() => {
    if (!personalization.enabled || !observedSince) return undefined;
    const signals = preferences.signals.filter(signal => signal.updatedAt >= observedSince);
    return new Set(generatedMintz.filter(mint =>
      preferenceScore({ ...mint, caption: "", hashtags: [] }, signals, mintz.currentTime) > 0,
    ).map(mint => mint.id));
  }, [generatedMintz, personalization.enabled, observedSince, preferences.signals, mintz.currentTime]);
  const sourceRegions = useMemo(() => new Map(generatedMintz.map(mint => [mint.id, sourceForMint(mint)?.region ?? null])), [generatedMintz, sourceForMint]);

  const refreshFeedGeneration = useCallback(() => {
    setNewNearby(false);
    if (onRefresh) onRefresh();
    else { window.scrollTo({ top: 0, behavior: "instant" }); mintz.refreshMintz(); }
  }, [mintz, onRefresh]);

  const rankedVideoMintz = useMemo(
    () => generatedMintz.filter((mint) => mint.media.some((media) => media.type === "video")),
    [generatedMintz],
  );

  const viewerMintz = useMemo(() => {
    if (!videoViewer) return [];

    const mintzById = new Map(
      allMintz.map((mint) => [mint.id, mint]),
    );

    return videoViewer.orderedMintIds.flatMap((mintId) => {
      const mint = mintzById.get(mintId);
      return mint ? [mint] : [];
    });
  }, [allMintz, videoViewer]);

  const closeVideoViewer = useCallback(() => {
    const returnScrollY = getMintVideoViewerReturnScrollY(
      videoViewer,
      window.scrollY,
    );
    setVideoViewer(null);

    window.requestAnimationFrame(() => {
      window.scrollTo({ top: returnScrollY, behavior: "auto" });
    });
  }, [videoViewer]);

  return (
    <div className="space-y-3">
      {notice && (
        <div
          role="status"
          className="cm-content-swap flex items-center justify-between gap-3 rounded-2xl bg-[var(--app-accent-soft)] px-4 py-3 text-sm font-semibold text-[var(--app-accent)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {sort === "cost" && <p role="status" className="px-2 text-xs text-[var(--app-text-secondary)]">Verified prices aren’t available in this feed yet. Showing the usual order.</p>}
      {preferences.syncError && <p role="status" className="text-xs text-[var(--app-text-secondary)]">Saved here · sync retrying</p>}
      <OfficialUpcomingEvents owner={viewer.account.id} events={events} visibleMintz={generatedMintz} now={mintz.currentTime} campus={getAccountConfiguredUniversityId(viewer.account) ?? null} />
      <MintFeedList
        onNotInterested={preferences.dismiss}
        mints={generatedMintz}
        relevantMintIds={relevantMintIds}
        generation={renderedGeneration}
        viewer={viewer}
        theme={theme}
        profiles={profiles}
        mintz={mintz}
        eventMoments={eventMoments}
        messageAffinityByUserId={messageAffinityByUserId}
        organizations={organizations}
        feedState={feedState}
        onOpenProfile={onOpenProfile}
        onMessageUser={onMessageUser}
        onRequestOrganization={
          onRequestOrganization
        }
        onNotice={setNotice}
        onFeedChromeChange={
          onFeedChromeChange
        }
        onRefresh={refreshFeedGeneration}
        reducedMotion={reducedMotion}
        autoplayVideo={autoplayVideo}
        surfaceActive={surfaceActive && !videoViewer}
        originRegion={boundaryOrigin}
        sourceRegions={sourceRegions}
        onNewNearby={newNearby ? refreshFeedGeneration : undefined}
        onOpenVideo={(mintId, mediaId) =>
          setVideoViewer(createMintVideoViewerState({
            mintId,
            mediaId,
            feedScrollY: window.scrollY,
            orderedMintIds: rankedVideoMintz.map((mint) => mint.id),
          }))
        }
      />

      {videoViewer && (
        <FullscreenVideoViewer
          mints={viewerMintz}
          initialMintId={videoViewer.mintId}
          initialMediaId={videoViewer.mediaId}
          feedState={feedState}
          mintz={mintz}
          eventMoments={eventMoments}
          messageAffinityByUserId={messageAffinityByUserId}
          onOpenProfile={onOpenProfile}
          onMessageUser={onMessageUser}
          autoplayVideo={autoplayVideo}
          reducedMotion={reducedMotion}
          suspended={!surfaceActive}
          onClose={closeVideoViewer}
        />
      )}
    </div>
  );
}
