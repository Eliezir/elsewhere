import { expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, ipcMain: {}, powerMonitor: {}, powerSaveBlocker: {}, Notification: class {} }));

it("measures WSL processor use between two checks", async () => {
  const { parseWslActivity } = await import("./autoSleepNative");
  const first = parseWslActivity("@@AGENT\n@@CPU 1000 50.00\n", null);
  expect(first.activity).toEqual({ agent: true, build: false, cores: null });
  const second = parseWslActivity("@@BUILD\n@@CPU 4000 80.00\n", first.sample);
  expect(second.activity).toEqual({ agent: false, build: true, cores: 1 });
  // WSL restarted: the counters went back, so there is nothing to compare.
  expect(parseWslActivity("@@CPU 10 2.00\n", second.sample).activity.cores).toBeNull();
  expect(() => parseWslActivity("", null)).toThrow();
});
