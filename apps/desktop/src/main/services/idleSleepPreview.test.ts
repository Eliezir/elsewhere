import { describe, expect, it, vi } from "vitest";
import { getIdleSleepPreview } from "./idleSleepPreview";
import { BUSY_SCRIPT } from "./pcMode";

const target = { host: "fixture", user: "tester" };

describe("idle sleep preview", () => {
  it.each(["an agent wrote something in the last 10 minutes", "the machine is under load", "a build or test is running"])(
    "keeps the PC awake for %s", async (reason) => {
      const probe = vi.fn().mockResolvedValue({ code: 0, stdout: `@@BUSY ${reason}\n@@DONE\n`, stderr: "" });
      await expect(getIdleSleepPreview(target, probe)).resolves.toEqual({ decision: "stay-awake", reasons: [reason] });
      expect(probe).toHaveBeenCalledExactlyOnceWith(target, BUSY_SCRIPT, { timeout: 20000 });
    },
  );

  it("does not recommend sleep when WSL looks quiet but Windows and duration are unverified", async () => {
    const probe = vi.fn().mockResolvedValue({ code: 0, stdout: "@@DONE\n", stderr: "" });
    await expect(getIdleSleepPreview(target, probe)).resolves.toMatchObject({ decision: "unknown" });
  });

  it.each([{ code: 0, stdout: "", stderr: "" }, { code: 255, stdout: "", stderr: "Connection timed out" }])(
    "does not recommend sleep when activity data is missing", async (fixture) => {
      const probe = vi.fn().mockResolvedValue(fixture);
      await expect(getIdleSleepPreview(target, probe)).resolves.toMatchObject({ decision: "unknown" });
    },
  );
});
