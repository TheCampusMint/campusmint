"use client";
import { useEffect, useState } from "react";
import type { Mint } from "@/types/mint";
import type { Event } from "@/types/event";

const minimum = 2;
const maximum = 100;
export function useEventSearch(query: string, owner: string, campus: string | null, previewCampus: string | null) {
  const term = query.trim().replace(/\s+/g, " ").slice(0, maximum);
  const key = owner && campus && term.length >= minimum ? JSON.stringify([owner, campus, previewCampus, term]) : "";
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; retry: number; events: Event[]; mintz: Mint[]; error: string | null }>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ search: term });
      if (previewCampus) params.set("universityId", previewCampus);
      async function read(path: string, field: "events" | "mintz") {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const data: Record<string, unknown> = await response.json();
        if (!Array.isArray(data[field])) throw new Error("invalid");
        return data[field].slice(0, 120);
      }
      const [published, userPosts] = await Promise.allSettled([
        read(`/api/events?${params}`, "events"),
        previewCampus ? Promise.resolve([]) : read(`/api/mintz?${new URLSearchParams({search: term})}`, "mintz"),
      ]);
      if (controller.signal.aborted) return;
      const events = published.status === "fulfilled" ? published.value.filter((event): event is Event =>
        !!event && typeof event.id === "string" && typeof event.title === "string" &&
        typeof event.campus === "string" && typeof event.eventStartAt === "string") : [];
      const mintz = userPosts.status === "fulfilled" ? userPosts.value.filter((mint): mint is Mint =>
        !!mint && typeof mint.id === "string" && typeof mint.authorId === "string" && mint.postType === "event" &&
        mint.status === "active" && !!mint.eventData && !mint.isDevelopment) : [];
      const denied = [published, userPosts].some(result => result.status === "rejected" && result.reason instanceof Error && result.reason.message === "401");
      const error = denied ? "Sign in again to search campus events."
        : published.status === "rejected" ? "Campus event search couldn’t load."
          : userPosts.status === "rejected" ? "Some event posts couldn’t load." : null;
      setResult({key, retry, events, mintz, error});
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, retry, term, previewCampus]);

  const current = key && result?.key === key && result.retry === retry ? result : null;
  return { events: current?.events, mintz: current?.mintz, loading: !!key && !current, error: current?.error, retry: () => setRetry(n => n + 1) };
}
