"use client";
import { useState } from "react";
import { directionsForEvent, publicEventShare } from "@/lib/events/publicEventShare";
import type { Event } from "@/types/event";

export function PublicEventActions({ event }: { event: Event }) {
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState(false);
  const share = publicEventShare(event);
  if (!share) return null;
  const maps = directionsForEvent(event);
  const copyText = `${share.text}\n${share.url}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setManual(false);
      setMessage("Event details copied.");
    } catch {
      setManual(true);
      setMessage("Select and copy the event details below.");
    }
  }
  async function openShare() {
    try {
      if (!navigator.share || (navigator.canShare && !navigator.canShare(share!))) {
        await copy();
        return;
      }
      await navigator.share(share!);
      setMessage("");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setMessage("Couldn’t open Share. Use Copy details.");
    }
  }
  const style = "inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2";
  return <div className="mt-2 text-[var(--app-text-primary)]">
    <div className="flex flex-wrap gap-x-2">
      <button type="button" className={style} onClick={() => void openShare()} aria-label={`Share event: ${share.title}`}>Share</button>
      <button type="button" className={style} onClick={() => void copy()} aria-label={`Copy event details: ${share.title}`}>Copy details</button>
      {maps && <>
        <a className={style} href={maps.apple} target="_blank" rel="noreferrer">Apple Maps</a>
        <a className={style} href={maps.google} target="_blank" rel="noreferrer">Google Maps</a>
      </>}
    </div>
    <p role="status" className="text-xs">{message}</p>
    {manual && <textarea readOnly className="mt-1 w-full rounded border border-[var(--app-border)] bg-[var(--app-surface)] p-2"
      rows={4} aria-label="Event details ready to copy" value={copyText} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
