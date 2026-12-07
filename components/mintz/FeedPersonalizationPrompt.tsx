"use client";

import type { FeedPersonalizationState } from "@/hooks/useFeedPersonalization";

export function FeedPersonalizationPrompt({ personalization }: { personalization: FeedPersonalizationState }) {
  if (!personalization.available || personalization.loading || personalization.decided) return null;
  const button = "min-h-11 flex-1 rounded-full border border-[var(--app-border)] px-4 py-2 text-sm font-bold text-[var(--app-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--app-accent)] disabled:opacity-60";
  return (
    <section aria-labelledby="featured-picks-title" className="mx-4 mb-3 max-w-lg rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 sm:mx-auto">
      <h2 id="featured-picks-title" className="text-base font-black">Personalize your featured picks?</h2>
      <p className="mt-1 text-sm leading-5 text-[var(--app-text-secondary)]">
        If you turn this on, CampusMint uses what you read and interact with in the app to choose featured posts. Your regular feed still works with this off. You can change it any time in Settings → Privacy.
      </p>
      {personalization.error && <p role="status" className="mt-2 text-sm text-[var(--app-text-secondary)]">{personalization.error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={button} disabled={personalization.saving} onClick={() => { void personalization.update(false); }}>Keep off</button>
        <button type="button" className={button} disabled={personalization.saving} onClick={() => { void personalization.update(true); }}>Turn on</button>
      </div>
    </section>
  );
}
