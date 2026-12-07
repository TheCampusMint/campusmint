"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type Consent = { enabled: boolean; decided: boolean };
type Status = Consent & { owner: string; loading: boolean; saving: boolean; error: string | null; retryChoice: boolean | null; observedSince?: string };
const disabled: Consent = { enabled: false, decided: false };
const unavailable = "Couldn’t check your choice. Featured personalization is off for now.";
const mutationError = "Couldn’t save your choice. Featured personalization is off for now.";

function holdKey(owner: string) {
  return `campusmint:featured-personalization-off-pending:${owner}`;
}

function revocationPending(owner: string) {
  try { return localStorage.getItem(holdKey(owner)) === "1"; } catch { return false; }
}

function saveRevocationHold(owner: string, pending: boolean) {
  try {
    if (pending) localStorage.setItem(holdKey(owner), "1");
    else localStorage.removeItem(holdKey(owner));
  } catch {}
}

function validConsent(value: unknown): value is Consent & { ok: true } {
  if (!value || typeof value !== "object") return false;
  const result = value as Record<string, unknown>;
  return result.ok === true && typeof result.decided === "boolean" && typeof result.enabled === "boolean" &&
    (!result.enabled || result.decided);
}

export function useFeedPersonalization(owner: string) {
  const [status, setStatus] = useState<Status>({ ...disabled, owner: "", loading: true, saving: false, error: null, retryChoice: null });
  const captureOwner = useRef("");
  const writeRequest = useRef<AbortController | null>(null);
  const readRequest = useRef<AbortController | null>(null);
  const pendingRevocations = useRef(new Set<string>());

  useLayoutEffect(() => () => { captureOwner.current = ""; }, [owner]);

  const canCapture = useCallback(() => Boolean(owner) && captureOwner.current === owner, [owner]);

  const load = useCallback(async () => {
    if (!owner || writeRequest.current) return;
    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;
    captureOwner.current = "";
    setStatus({ ...disabled, owner, loading: true, saving: false, error: null, retryChoice: null });
    try {
      const response = await fetch("/api/feed/personalization", { cache: "no-store", signal: request.signal });
      const data: unknown = await response.json();
      if (!response.ok || !validConsent(data)) throw new Error();
      if (request.signal.aborted) return;
      const blocked = pendingRevocations.current.has(owner) || revocationPending(owner);
      if (blocked && data.enabled) {
        setStatus({ enabled: false, decided: true, owner, loading: false, saving: false, error: mutationError, retryChoice: false });
        return;
      }
      if (blocked) {
        pendingRevocations.current.delete(owner);
        saveRevocationHold(owner, false);
      }
      captureOwner.current = data.enabled ? owner : "";
      setStatus({ enabled: data.enabled, decided: data.decided, owner, loading: false, saving: false, error: null, retryChoice: null, observedSince: data.enabled ? new Date().toISOString() : undefined });
    } catch {
      if (!request.signal.aborted) setStatus({ ...disabled, owner, loading: false, saving: false, error: unavailable, retryChoice: null });
    } finally {
      if (readRequest.current === request) readRequest.current = null;
    }
  }, [owner]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const focus = () => { if (!document.hidden) void load(); };
    const onConsentStorage = (event: StorageEvent) => {
      if (!owner || event.key !== holdKey(owner)) return;
      if (event.newValue === "1") captureOwner.current = "";
      void load();
    };
    window.addEventListener("focus", focus);
    window.addEventListener("storage", onConsentStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener("storage", onConsentStorage);
      captureOwner.current = "";
      readRequest.current?.abort();
      writeRequest.current?.abort();
      readRequest.current = null;
      writeRequest.current = null;
    };
  }, [load, owner]);

  const update = useCallback(async (enabled: boolean) => {
    if (!owner || writeRequest.current) return;
    readRequest.current?.abort();
    const request = new AbortController();
    writeRequest.current = request;
    captureOwner.current = "";
    if (!enabled) {
      pendingRevocations.current.add(owner);
      saveRevocationHold(owner, true);
    }
    setStatus(current => ({ ...disabled, decided: current.owner === owner && current.decided, owner, loading: false, saving: true, error: null, retryChoice: null }));
    try {
      const response = await fetch("/api/feed/personalization", {
        method: "PATCH",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
        signal: request.signal,
      });
      const data: unknown = await response.json();
      if (!response.ok || !validConsent(data) || !data.decided || data.enabled !== enabled) throw new Error();
      if (request.signal.aborted) return;
      pendingRevocations.current.delete(owner);
      saveRevocationHold(owner, false);
      captureOwner.current = enabled ? owner : "";
      setStatus({ enabled, decided: true, owner, loading: false, saving: false, error: null, retryChoice: null, observedSince: enabled ? new Date().toISOString() : undefined });
    } catch {
      if (!request.signal.aborted) {
        setStatus(current => ({ ...disabled, decided: current.owner === owner && current.decided, owner, loading: false, saving: false, error: mutationError, retryChoice: enabled }));
      }
    } finally {
      if (writeRequest.current === request) writeRequest.current = null;
    }
  }, [owner]);

  const ready = Boolean(owner) && status.owner === owner;
  return {
    available: Boolean(owner),
    enabled: ready && status.enabled,
    decided: ready && status.decided,
    loading: Boolean(owner) && (!ready || status.loading),
    saving: ready && status.saving,
    error: ready ? status.error : null,
    retryChoice: ready ? status.retryChoice : null,
    observedSince: ready && status.enabled ? status.observedSince : undefined,
    canCapture,
    update,
    retry: load,
  };
}

export type FeedPersonalizationState = ReturnType<typeof useFeedPersonalization>;
