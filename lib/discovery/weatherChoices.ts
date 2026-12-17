export type VenueChoice = "auto" | "balanced" | "indoor" | "outdoor";
export type VenueSetting = "indoor" | "outdoor";
export type CampusWeather = { preference: VenueSetting; validUntil: number };
export const weatherChoices = [["auto", "Weather"], ["indoor", "Indoors"], ["outdoor", "Outdoors"], ["balanced", "Balanced"]] as const;

export function forecastChoice(periods: unknown[], now: number): CampusWeather | null {
  for (const item of periods) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    if (typeof p.startTime !== "string" || typeof p.endTime !== "string") continue;
    const start = Date.parse(p.startTime), end = Date.parse(p.endTime);
    if (!(start <= now && now < end)) continue;
    const condition = typeof p.shortForecast === "string" ? p.shortForecast.toLowerCase() : "";
    const temp = typeof p.temperature === "number" ? p.temperature : NaN;
    const f = p.temperatureUnit === "F" ? temp : p.temperatureUnit === "C" ? temp * 9 / 5 + 32 : NaN;
    if (/\b(rain|showers?|snow|sleet|drizzle|thunderstorms?|hail|flooding)\b/.test(condition) || f <= 40) return { preference: "indoor", validUntil: end };
    if (/^(mostly |partly )?(clear|sunny|cloudy)$/.test(condition) && f > 40 && f < 95) return { preference: "outdoor", validUntil: end };
    return null;
  }
  return null;
}
