"use client";
import { useEffect, useRef, useState } from "react";

export function MotionDeleteButton({ onDelete }: { onDelete: () => void }) {
  const timer = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const stop = () => { window.clearTimeout(timer.current); setHolding(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (confirming) cancelButton.current?.focus(); }, [confirming]);
  const request = () => { stop(); setConfirming(true); };
  return <span className="inline-flex flex-wrap items-center gap-2" onKeyDown={(event) => {
    if (event.key === "Escape" && confirming) { event.stopPropagation(); setConfirming(false); button.current?.focus(); }
  }}>
    <button ref={button} type="button" aria-expanded={confirming} className="cm-hold rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700" data-holding={holding}
      onPointerDown={(event) => { if (event.button !== 0 || !event.isPrimary || confirming) return; setHolding(true); timer.current = window.setTimeout(request, 550); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop} onClick={request}>Delete</button>
    {confirming && <span role="group" aria-label="Confirm deletion" className="flex flex-wrap items-center gap-2 text-xs">
      <span>Delete this Mint?</span>
      <button ref={cancelButton} type="button" className="rounded-lg border px-3 py-2" onClick={() => { setConfirming(false); button.current?.focus(); }}>Cancel</button>
      <button type="button" className="rounded-lg border border-rose-200 px-3 py-2 font-bold text-rose-700" onClick={() => { setConfirming(false); onDelete(); }}>Delete permanently</button>
    </span>}
  </span>;
}
