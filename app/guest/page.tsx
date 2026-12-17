import type { CSSProperties } from "react";
import { getAppearanceCssVariables, getAppearanceTokens } from "@/data/appearance";
import Link from "next/link";
import { GuestEvents } from "./GuestEvents";
export const metadata = { title: "Browse as guest · Campus Mint", robots: { index: false, follow: false } };

export default function GuestPage() {
  const seasonal = getAppearanceCssVariables(getAppearanceTokens({ scheme: "seasonal", accentSource: "brand", tint: "slate" }, null)) as CSSProperties;
  return <main style={seasonal} className="campus-app-shell cm-phone-frame mx-auto min-h-dvh max-w-[430px] space-y-5 px-4 py-8 pb-24 text-[var(--app-text-primary)]">
    <header className="sticky top-2 z-20 grid grid-cols-[1fr_auto_1fr] items-center gap-1">
      <span className="justify-self-start rounded-full bg-[var(--app-surface)] px-3 py-2 text-xs font-semibold">Guest</span>
      <h1 className="rounded-full bg-[var(--app-surface)] px-3 py-2 text-center text-sm font-extrabold">College Station</h1>
      <Link href="/" className="min-h-11 justify-self-end rounded-full bg-[var(--app-surface)] px-3 py-3 text-sm font-semibold">Sign in</Link>
    </header>
    <GuestEvents />
  </main>;
}
