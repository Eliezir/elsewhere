import { afterEach, expect, it, vi } from "vitest";
import { weatherOver } from "./weather";

const town = { name: "Lisbon", area: "Portugal", lat: 38.7, lon: -9.1 };
const sky = () => Response.json({ current: { weather_code: 3, is_day: 1 }, daily: { sunrise: [1], sunset: [2] } });
afterEach(() => vi.unstubAllGlobals());

it("asks once for both windows, and again after a while, a failure or another town", async () => {
  const fetch = vi.fn(async () => sky());
  vi.stubGlobal("fetch", fetch);
  const [a, b] = await Promise.all([weatherOver(town, 0), weatherOver(town, 5)]);
  expect(a).toEqual(b);
  expect(fetch).toHaveBeenCalledTimes(1);
  await weatherOver(town, 3600_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  fetch.mockRejectedValueOnce(new Error("offline"));
  expect(await weatherOver({ ...town, lat: 41.1 }, 3600_000)).toBeNull();
  expect(await weatherOver({ ...town, lat: 41.1 }, 3600_001)).toMatchObject({ code: 3 });
  expect(fetch).toHaveBeenCalledTimes(4);
});
