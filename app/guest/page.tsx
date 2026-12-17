import type { CSSProperties } from "react";
import { getAppearanceCssVariables, getAppearanceTokens } from "@/data/appearance";
import Link from "next/link";
import { GuestEvents } from "./GuestEvents";
export const metadata = { title: "Browse as guest · Campus Mint", robots: { index: false, follow: false } };

export default function GuestPage() {
  const neutral = getAppearanceCssVariables(getAppearanceTokens({ scheme: "light", accentSource: "brand", tint: "slate" }, null)) as CSSProperties;
  return <main style={neutral} className="campus-app-shell mx-auto min-h-dvh max-w-3xl space-y-6 px-5 py-10 text-[var(--app-text-primary)]">
    <header className="flex flex-wrap justify-between gap-3">
      <div><h1 className="text-3xl font-bold">Texas A&amp;M events</h1><p className="mt-2 text-sm">Guest view · Public listings only · No location required</p></div>
      <Link href="/" className="min-h-11 rounded-full px-4 py-3 text-sm font-semibold underline">Sign in</Link>
    </header>
    <GuestEvents />
  </main>;
}
