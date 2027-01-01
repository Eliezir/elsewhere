import { afterEach, expect, it, vi } from "vitest";
import { findTowns, readWeather, sceneryOf, skyOf, type Weather } from "./weather";

const H = 3600_000;
const noon = new Date("2026-06-10T12:00:00").getTime();
const sky = (code: number, now: number, change: Partial<Weather> = {}): Weather => ({ code, day: now > noon - 6 * H && now < noon + 6 * H, sunrise: noon - 6 * H, sunset: noon + 6 * H, at: now, ...change });
const at = (code: number, now: number, change?: Partial<Weather>) => sceneryOf(sky(code, now, change), now);

afterEach(() => vi.unstubAllGlobals());

it("goes through the places as a clear day passes", () => {
  expect([noon - 6 * H, noon, noon + 6 * H, noon + 9 * H].map((now) => at(0, now).place)).toEqual(["lake", "meadow", "forest", "night"]);
});

it("follows the weather by day and by night", () => {
  const night = noon + 9 * H;
  expect([3, 45, 61, 75, 95].map((code) => at(code, noon))).toEqual([
    { place: "clouds", falling: null }, { place: "fog", falling: null }, { place: "rain", falling: "rain" }, { place: "snowday", falling: "snow" }, { place: "rain", falling: "rain" },
  ]);
  expect([3, 75, 81].map((code) => at(code, night).place)).toEqual(["night", "snow", "rain"]);
});

it("knows every code the service can send", () => {
  expect([0, 1, 2, 3, 45, 48, 51, 57, 61, 67, 71, 77, 80, 82, 85, 86, 95, 99].map(skyOf)).toEqual(["clear", "clear", "clouds", "clouds", "fog", "fog", "rain", "rain", "rain", "rain", "snow", "snow", "rain", "rain", "snow", "snow", "storm", "storm"]);
});

it("turns dark on time with a reading from before sunset", () => {
  const now = noon + 6 * H + 50 * 60_000;
  expect(at(0, now, { at: now - 2 * H, day: false }).place).toBe("night");
  expect(at(3, noon + 6 * H + 10 * 60_000, { day: true }).place).toBe("night");
});

it("only trusts the clock without a recent reading", () => {
  expect(sceneryOf(null, noon)).toEqual({ place: "meadow", falling: null });
  expect(sceneryOf(null, noon + 10 * H).place).toBe("night");
  expect(at(61, noon, { at: noon - 4 * H }).place).toBe("meadow");
});

it("works where the sun doesn't set", () => {
  expect(at(0, noon + 11 * H, { day: true, sunrise: 0, sunset: 0 }).place).toBe("meadow");
});

it("finds towns, and rounds where they are", async () => {
  const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ results: [{ name: "Lisbon", latitude: 38.72509, longitude: -9.1498, admin1: "Lisbon District", country: "Portugal" }] }));
  vi.stubGlobal("fetch", fetch);
  expect(await findTowns(" Lisb ")).toEqual([{ name: "Lisbon", area: "Lisbon District, Portugal", lat: 38.7, lon: -9.1 }]);
  expect(fetch.mock.calls[0]?.[0]).toContain("name=Lisb&");
  expect(await findTowns("L")).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.stubGlobal("fetch", async () => Response.json({ generationtime_ms: 1 }));
  expect(await findTowns("Nowhere")).toEqual([]);
});

it("reads the weather, and fails on an answer it doesn't know", async () => {
  const town = { name: "Lisbon", area: "", lat: 38.7, lon: -9.1 };
  vi.stubGlobal("fetch", async () => Response.json({ current: { weather_code: 61, is_day: 1 }, daily: { sunrise: [10], sunset: [20] } }));
  expect(await readWeather(town, 5)).toEqual({ code: 61, day: true, sunrise: 10_000, sunset: 20_000, at: 5 });
  vi.stubGlobal("fetch", async () => new Response("busy", { status: 429 }));
  await expect(readWeather(town)).rejects.toThrow("429");
});
