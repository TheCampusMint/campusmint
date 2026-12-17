import { configuredUniversityIds, universities } from "@/data/universities";
import { forecastChoice } from "@/lib/discovery/weatherChoices";

export async function GET(request: Request) {
  const campus = configuredUniversityIds.find(id => id === new URL(request.url).searchParams.get("campus"));
  if (!campus) return Response.json({ weather: null });
  const { campusLatitude, campusLongitude } = universities[campus];
  // Fixed, public campus centers only. Never accept device/user coordinates.
  const options = {
    headers: { "User-Agent": "CampusMint (https://www.thecampusmint.com)", Accept: "application/geo+json" },
    signal: AbortSignal.timeout(6500),
    redirect: "error" as const,
    next: { revalidate: 600 },
  };
  try {
    const point = await fetch(`https://api.weather.gov/points/${campusLatitude.toFixed(2)},${campusLongitude.toFixed(2)}`, options);
    if (!point.ok) throw new Error("No weather grid");
    const url = (await point.json()).properties?.forecastHourly;
    if (typeof url !== "string" || !/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast\/hourly$/.test(url)) throw new Error("No hourly forecast");
    const forecast = await fetch(url, options);
    if (!forecast.ok) throw new Error("No hourly forecast");
    const periods = (await forecast.json()).properties?.periods;
    return Response.json({ weather: Array.isArray(periods) ? forecastChoice(periods, Date.now()) : null });
  } catch { return Response.json({ weather: null }); }
}
