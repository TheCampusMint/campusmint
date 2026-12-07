"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { areDevelopmentFixturesEnabled } from "@/lib/runtime/fixturePolicy";
import { interestTopics, mergeFeedSignals, type FeedSignal, type InterestReason } from "@/lib/social/feedPreferences";
import type { FeedPersonalizationState } from "@/hooks/useFeedPersonalization";
import type { Mint } from "@/types/mint";

const keyFor = (userId: string) => `campusmint:feed-preferences:${userId}:v2`;

function explicitOnly(value: unknown): FeedSignal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => (
    item && ["creator", "content", "relevance"].includes(item.reason) &&
    typeof item.mintId === "string" && typeof item.authorId === "string" &&
    typeof item.updatedAt === "string" && Number.isFinite(Date.parse(item.updatedAt)) &&
    Array.isArray(item.topics)
  ) ? [{ mintId: item.mintId, authorId: item.authorId, topics: item.topics.filter((topic: unknown): topic is string => typeof topic === "string"), weight: 0, reason: item.reason, updatedAt: item.updatedAt }] : []);
}

function readAndCleanLocal(userId: string) {
  try {
    const key = keyFor(userId);
    const raw = localStorage.getItem(key);
    if (raw == null) return [];
    const explicit = explicitOnly(JSON.parse(raw));
    localStorage.setItem(key, JSON.stringify(explicit));
    return explicit;
  } catch {
    try { localStorage.removeItem(keyFor(userId)); } catch {}
    return [];
  }
}

function serialize(signals: FeedSignal[]) {
  return JSON.stringify(signals.slice(0, 50).map(({ mintId, weight, reason, updatedAt }) => ({ mintId, weight, reason, updatedAt })));
}

export function useFeedPreferences(userId: string, learned: FeedSignal[], personalization: FeedPersonalizationState) {
  const [state, setState] = useState<{ owner: string; signals: FeedSignal[] }>({ owner: "", signals: [] });
  const [syncError, setSyncError] = useState(false);
  const [retry, setRetry] = useState(0);
  const remote = !areDevelopmentFixturesEnabled() && personalization.available;
  const { enabled, canCapture } = personalization;
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const local = readAndCleanLocal(userId);
    const merge = (next: FeedSignal[]) => {
      if (!controller.signal.aborted) setState(current => ({ owner: userId, signals: mergeFeedSignals(next, current.owner === userId ? current.signals : []) }));
    };
    const timer = setTimeout(() => merge(local), 0);
    // This endpoint returns explicit “Not interested” feedback only.
    const load = () => {
      if (document.hidden || !remote) return;
      fetch("/api/feed/preferences", { cache: "no-store", signal: controller.signal }).then(async response => {
        if (response.ok) merge(explicitOnly((await response.json())?.signals));
      }).catch(() => {});
    };
    load();
    window.addEventListener("focus", load);
    const refresh = setInterval(load, 60_000);
    return () => { clearTimeout(timer); clearInterval(refresh); controller.abort(); window.removeEventListener("focus", load); };
  }, [userId, remote]);

  const signals = useMemo(() => state.owner === userId ? state.signals : [], [state, userId]);
  useEffect(() => {
    if (state.owner === userId && userId) try { localStorage.setItem(keyFor(userId), JSON.stringify(signals)); } catch {}
  }, [signals, state.owner, userId]);

  const explicitSignature = serialize(signals);
  const learnedSignature = enabled ? serialize(learned.filter(signal => !signal.reason)) : "[]";
  useEffect(() => {
    if (!remote || state.owner !== userId || explicitSignature === "[]") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/feed/preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"signals":${explicitSignature}}`, signal: controller.signal })
        .then(response => { if (!controller.signal.aborted) setSyncError(!response.ok); })
        .catch(() => { if (!controller.signal.aborted) setSyncError(true); });
    }, 1500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [explicitSignature, remote, state.owner, userId, retry]);

  useEffect(() => {
    if (!remote || !enabled || learnedSignature === "[]") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (!canCapture()) return;
      fetch("/api/feed/preferences", { method: "POST", headers: { "Content-Type": "application/json" }, body: `{"signals":${learnedSignature}}`, signal: controller.signal }).catch(() => {});
    }, 1500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [learnedSignature, remote, enabled, canCapture]);

  const dismiss = useCallback((mint: Mint, reason: InterestReason) => {
    setState(current => ({ owner: userId, signals: mergeFeedSignals(current.owner === userId ? current.signals : [], [{ mintId: mint.id, authorId: mint.authorId, topics: interestTopics(mint), weight: 0, reason, updatedAt: new Date().toISOString() }]) }));
  }, [userId]);

  useEffect(() => {
    if (!syncError) return;
    const timer = setTimeout(() => setRetry(value => value + 1), 30_000);
    return () => clearTimeout(timer);
  }, [syncError, retry]);

  return { signals, dismiss, syncError };
}
