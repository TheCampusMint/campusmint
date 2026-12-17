"use client";

import { useEffect, useState } from "react";
import { campusEvents as lastVerifiedEvents } from "@/data/events";
import { universities, type UniversityId } from "@/data/universities";
import { campusReadScope } from "@/lib/runtime/campusPreview";
import type { Event } from "@/types/event";

export function useCampusEvents(requestedUniversityId?: UniversityId | null, accountId = "") {
  const scope = campusReadScope(accountId, requestedUniversityId);
  const [state, setState] = useState<{ scope: string; events: Event[]; loading: boolean; usingLastVerifiedSnapshot: boolean }>({ scope: "", events: [], loading: true, usingLastVerifiedSnapshot: true });
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const query = requestedUniversityId
      ? `?universityId=${encodeURIComponent(requestedUniversityId)}`
      : "";
    const refreshInterval = 30 * 60 * 1000;
    let checkedAt = 0;
    let refreshing = false;

    async function refresh() {
      if (!active || refreshing || !accountId || document.visibilityState !== "visible" || Date.now() - checkedAt < refreshInterval) return;
      refreshing = true;
      checkedAt = Date.now();
      try {
        const response = await fetch(`/api/events${query}`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          if (active) setState({ scope, events: [], loading: false, usingLastVerifiedSnapshot: false });
          return;
        }
        const payload = await response.json() as { ok?: boolean; events?: Event[] };
        if (!active) return;
        if (!response.ok || !payload.ok || !payload.events) throw new Error("Events unavailable");
        setState({ scope, events: payload.events, loading: false, usingLastVerifiedSnapshot: false });
      } catch {
        if (active) setState((previous) => {
          if (previous.scope === scope && !previous.usingLastVerifiedSnapshot) return previous;
          return { scope, events: requestedUniversityId ? lastVerifiedEvents.filter((event) => universities[requestedUniversityId].accessibleCampuses.includes(event.campus)) : [], loading: false, usingLastVerifiedSnapshot: true };
        });
      } finally {
        refreshing = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), refreshInterval);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [requestedUniversityId, accountId, scope]);
  // Hide the previous campus during render, before the next effect runs.
  return state.scope === scope ? state : { scope, events: [], loading: Boolean(accountId), usingLastVerifiedSnapshot: false };
}

export type CampusEventsState = ReturnType<typeof useCampusEvents>;
