import { expect, it, vi } from "vitest";
import type { RgbResult } from "@vmc/shared/rgb";
import { createRgbAutomation, rgbEligibility, type RgbObservation } from "./rgbAutomation";

const baseline: RgbObservation = {
  enabled: true, manualOverride: false, mode: "work", modeGeneration: 1,
  remote: "unknown", home: "away", awayGeneration: 1, localIdleSeconds: 600,
};
const reply = (status: RgbResult["status"]): RgbResult => ({
  status, state: { supported: true, server: "ready", profiles: ["off", "on"], selected: { off: "off", restore: "on" }, configured: true, lastRequest: null },
});

it("requires opt-in, a Mac away from home, no Game Mode and ten minutes of known local idleness", () => {
  expect(rgbEligibility({ ...baseline, enabled: false })).toBe("disabled");
  expect(rgbEligibility({ ...baseline, manualOverride: true })).toBe("manual-override");
  expect(rgbEligibility({ ...baseline, mode: "game" })).toBe("game-mode");
  expect(rgbEligibility({ ...baseline, remote: "connected" })).toBe("mac-connected");
  expect(rgbEligibility({ ...baseline, home: "home" })).toBe("at-home");
  expect(rgbEligibility({ ...baseline, home: "unknown" })).toBe("presence-unknown");
  expect(rgbEligibility({ ...baseline, localIdleSeconds: null })).toBe("input-unverified");
  expect(rgbEligibility({ ...baseline, localIdleSeconds: 599 })).toBe("waiting-for-idle");
  expect(rgbEligibility(baseline)).toBe("ready");
});

it("applies in Work Mode and when no mode was chosen", () => {
  expect(rgbEligibility({ ...baseline, mode: "unknown" })).toBe("ready");
  expect(rgbEligibility({ ...baseline, remote: "disconnected" })).toBe("ready");
});

it("does not dispatch after a last-minute return home, mode switch or manual request", async () => {
  for (const veto of [{ home: "home" as const }, { remote: "connected" as const }, { mode: "game" as const }, { manualOverride: true }, { awayGeneration: 2 }]) {
    let state = baseline;
    const automation = createRgbAutomation(async (guard) => {
      state = { ...baseline, ...veto };
      expect(guard()).toBe(false);
      return reply("cancelled");
    }, () => state);
    await automation.sample();
  }
});

it("sends Lights Off once per away period, even when the result is unverified", async () => {
  let state = baseline;
  const send = vi.fn(async (guard: () => boolean) => {
    expect(guard()).toBe(true);
    return reply("server-unavailable");
  });
  const automation = createRgbAutomation(send, () => state);
  expect(await automation.sample()).toBe("request-failed");
  expect(await automation.sample()).toBe("already-requested");
  expect(send).toHaveBeenCalledOnce();
  state = { ...baseline, awayGeneration: 2 };
  expect(await automation.sample()).toBe("request-failed");
  expect(send).toHaveBeenCalledTimes(2);
});
