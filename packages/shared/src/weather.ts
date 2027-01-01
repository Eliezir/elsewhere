import { z } from "zod";
import type { Place } from "./theme";

/** Open-Meteo needs no account or key. It only hears about the town someone chose, never where they are. */
const FORECAST = "https://api.open-meteo.com/v1/forecast";
const TOWNS = "https://geocoding-api.open-meteo.com/v1/search";
/** Its licence asks for the name and the link. */
export const WEATHER_SOURCE = { name: "Open-Meteo", url: "https://open-meteo.com/" } as const;

export const TownSchema = z.object({
  name: z.string().min(1).max(120),
  /** Region and country, to tell two towns with one name apart. */
  area: z.string().max(200).catch(""),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type Town = z.infer<typeof TownSchema>;

export const WeatherSchema = z.object({
  /** WMO weather code. */
  code: z.number().int().min(0).max(99),
  day: z.boolean(),
  /** In milliseconds. Near the poles both can be 0 on days without them. */
  sunrise: z.number(),
  sunset: z.number(),
  at: z.number(),
});
export type Weather = z.infer<typeof WeatherSchema>;

export const WEATHER_EVERY_MS = 20 * 60_000;
/** Older than this says nothing about the sky now. */
const STALE_MS = 3 * 3600_000;
const EDGE_MS = 45 * 60_000;
const TIMEOUT_MS = 10_000;

async function ask(url: string): Promise<unknown> {
  // React Native has no AbortSignal.timeout.
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const answer = await fetch(url, { signal: stop.signal });
    if (!answer.ok) throw new Error(`The weather service answered ${answer.status}.`);
    return await answer.json();
  } finally {
    clearTimeout(timer);
  }
}

const FoundSchema = z.object({
  results: z.array(z.object({ name: z.string(), latitude: z.number(), longitude: z.number(), admin1: z.string().optional(), country: z.string().optional() })).default([]),
});

export async function findTowns(text: string): Promise<Town[]> {
  const name = text.trim().slice(0, 100);
  if (name.length < 2) return [];
  const { results } = FoundSchema.parse(await ask(`${TOWNS}?${new URLSearchParams({ name, count: "5", language: "en" })}`));
  // One decimal is about 11 km, which is enough for the sky.
  const near = (value: number) => Math.round(value * 10) / 10;
  return results.map((town) => ({ name: town.name, area: [town.admin1, town.country].filter((part, i, all) => part && part !== town.name && all.indexOf(part) === i).join(", "), lat: near(town.latitude), lon: near(town.longitude) }));
}

const NowSchema = z.object({
  current: z.object({ weather_code: z.number(), is_day: z.number() }),
  daily: z.object({ sunrise: z.array(z.number()).min(1), sunset: z.array(z.number()).min(1) }),
});

export async function readWeather({ lat, lon }: Town, now = Date.now()): Promise<Weather> {
  const query = new URLSearchParams({ latitude: String(lat), longitude: String(lon), current: "weather_code,is_day", daily: "sunrise,sunset", timezone: "auto", timeformat: "unixtime", forecast_days: "1" });
  const { current, daily } = NowSchema.parse(await ask(`${FORECAST}?${query}`));
  return WeatherSchema.parse({ code: current.weather_code, day: current.is_day === 1, sunrise: (daily.sunrise[0] ?? 0) * 1000, sunset: (daily.sunset[0] ?? 0) * 1000, at: now });
}

export type Sky = "clear" | "clouds" | "fog" | "rain" | "snow" | "storm";
export function skyOf(code: number): Sky {
  if (code <= 1) return "clear";
  if (code <= 3) return "clouds";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return code >= 51 ? "rain" : "clouds";
}

export interface Scenery { place: Place; falling: "rain" | "snow" | null }

/** Without a recent reading, only the time of day is known. */
export function sceneryOf(weather: Weather | null, now = Date.now()): Scenery {
  const fresh = weather !== null && Math.abs(now - weather.at) < STALE_MS ? weather : null;
  if (!fresh) {
    const hour = new Date(now).getHours();
    return { place: hour >= 7 && hour < 18 ? "meadow" : "night", falling: null };
  }
  const near = (moment: number) => moment > 0 && Math.abs(now - moment) < EDGE_MS;
  // The reading can be older than the last sunrise or sunset.
  const day = fresh.sunrise > 0 && fresh.sunset > 0 && now >= fresh.sunrise - EDGE_MS && now <= fresh.sunset + EDGE_MS ? now > fresh.sunrise && now < fresh.sunset : fresh.day;
  switch (skyOf(fresh.code)) {
    case "clear": return { place: near(fresh.sunrise) ? "lake" : near(fresh.sunset) ? "forest" : day ? "meadow" : "night", falling: null };
    case "clouds": return { place: day ? "clouds" : "night", falling: null };
    case "fog": return { place: day ? "fog" : "rain", falling: null };
    case "snow": return { place: day ? "snowday" : "snow", falling: "snow" };
    default: return { place: "rain", falling: "rain" };
  }
}

export const SKY_WORDS: Record<Sky, string> = { clear: "Clear sky", clouds: "Cloudy", fog: "Fog", rain: "Rain", snow: "Snow", storm: "Thunderstorm" };
