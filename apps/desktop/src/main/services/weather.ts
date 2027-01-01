import { readWeather, WEATHER_EVERY_MS, type Town, type Weather } from "@vmc/shared/weather";

let last: { key: string; at: number; reading: Promise<Weather | null> } | null = null;

/** Both windows ask, and share one request. A failed one is tried again the next time. */
export function weatherOver(town: Town, now = Date.now()): Promise<Weather | null> {
  const key = `${town.lat},${town.lon}`;
  if (last?.key === key && now - last.at < WEATHER_EVERY_MS / 2) return last.reading;
  const mine = { key, at: now, reading: readWeather(town, now).catch(() => { if (last === mine) last = null; return null; }) };
  last = mine;
  return mine.reading;
}
