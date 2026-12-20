import { expect, it, vi } from "vitest";
import type { RgbResult } from "@vmc/shared/rgb";
import { createRgbAutomation, rgbEligibility, type RgbObservation } from "./rgbAutomation";

const baseline: RgbObservation = {
  enabled: true, manualOverride: false, mode: "work", modeGeneration: 1,
  presence: "disconnected", sessionGeneration: 1, localIdleSeconds: 600,
};
const reply = (status: RgbResult["status"]): RgbResult => ({
  status, state: { supported: true, configured: { executable: true, off: true, restore: true }, lastRequest: null },
});

it("requires opt-in, confirmed Work, authenticated disconnect and ten minutes of known local idleness", () => {
  expect(rgbEligibility({ ...baseline, enabled: false })).toBe("disabled");
  expect(rgbEligibility({ ...baseline, manualOverride: true })).toBe("manual-override");
  expect(rgbEligibility({ ...baseline, mode: "game" })).toBe("not-work-mode");
  expect(rgbEligibility({ ...baseline, mode: "unknown" })).toBe("not-work-mode");
  expect(rgbEligibility({ ...baseline, presence: "unknown" })).toBe("connection-unknown");
  expect(rgbEligibility({ ...baseline, presence: "connected" })).toBe("mac-connected");
  expect(rgbEligibility({ ...baseline, localIdleSeconds: null })).toBe("input-unverified");
  expect(rgbEligibility({ ...baseline, localIdleSeconds: 599 })).toBe("waiting-for-idle");
  expect(rgbEligibility(baseline)).toBe("ready");
});

it("does not dispatch after a last-minute reconnect, mode switch or manual request", async () => {
  for (const veto of [{ presence: "connected" as const }, { mode: "game" as const }, { manualOverride: true }]) {
    let state = baseline;
    const automation = createRgbAutomation(async (guard) => {
      state = { ...baseline, ...veto };
      expect(guard()).toBe(false);
      return reply("cancelled");
    }, () => state);
    await automation.sample();
  }
});

it("never retries an unverified physical result in the same disconnected session", async () => {
  const send = vi.fn(async (guard: () => boolean) => {
    expect(guard()).toBe(true);
    return reply("command-failed");
  });
  const automation = createRgbAutomation(send, () => baseline);
  expect(await automation.sample()).toBe("request-failed");
  expect(await automation.sample()).toBe("already-requested");
  expect(send).toHaveBeenCalledOnce();
});
