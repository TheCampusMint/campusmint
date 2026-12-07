"use client";

import { useCallback, useMemo, useState } from "react";

import { useFeedPreferences } from "@/hooks/useFeedPreferences";
import { learnFeedSignals } from "@/lib/social/feedPreferences";
import type { FeedPersonalizationState } from "@/hooks/useFeedPersonalization";
import { FullscreenVideoViewer } from "@/components/mintz/FullscreenVideoViewer";
import { MintFeedList } from "@/components/mintz/MintFeedList";
import { developmentOrganizations } from "@/data/organizations";
import { areDevelopmentFixturesEnabled } from "@/lib/runtime/fixturePolicy";
import type { UniversityTheme } from "@/data/universities";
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
import type { CampusMintUser } from "@/types/profile";
import type { Story } from "@/types/story";
import type { Event } from "@/types/event";

type CampusMintFeedProps = {
  viewer: CampusMintUser;
  theme: UniversityTheme;
  profiles: ProfilesState;
  mintz: MintzState;
  organizations: OrganizationsState;
  eventMoments: EventMomentsState;
  events: Event[];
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
  const generatedMintz = useMemo(() => {
    const byId = new Map(visibleMintz.map((mint) => [mint.id, mint]));
    return flattenFeedGeneration(renderedGeneration).flatMap((id) => {
      const mint = byId.get(id);
      return mint ? [mint] : [];
    });
  }, [renderedGeneration, visibleMintz]);

  const refreshFeedGeneration = useCallback(() => {
    if (onRefresh) onRefresh();
    else mintz.refreshMintz();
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

      {preferences.syncError && <p role="status" className="text-xs text-[var(--app-text-secondary)]">Saved here · sync retrying</p>}
      <MintFeedList
        onNotInterested={preferences.dismiss}
        mints={generatedMintz}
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
        surfaceActive={surfaceActive}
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
