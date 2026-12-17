import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
test("phone width remains centered and web Home exposes just the native three-button notch", () => {
  const css=read("../app/globals.css"), shell=read("../components/shell/CampusAppShell.tsx");
  assert.match(css,/--cm-phone-width: 430px/);
  assert.match(css,/\.cm-phone-frame\s*\{[^}]+width: 100%;[^}]+max-width: var\(--cm-phone-width\);[^}]+margin-inline: auto;/s);
  const notch=shell.split("data-phone-notch")[1].split("</nav>")[0];
  assert.deepEqual([...notch.matchAll(/aria-label="([^"]+)"/g)].map(m=>m[1]),["Create Mint","Feed","Profile"]);
});
test("post starts with photo and settings remain a closeable bottom sheet", () => {
  const card=read("../components/mintz/MintCard.tsx").split("<article")[1];
  assert.ok(card.indexOf("<MintMediaCarousel") < card.indexOf("<header"));
  const settings=read("../components/shell/SettingsPanel.tsx");
  assert.match(settings,/settings-backdrop fixed inset-0.*flex items-end justify-center/);
  assert.match(settings,/label="Close settings"/);
});
