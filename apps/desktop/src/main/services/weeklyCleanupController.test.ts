import type { CleanupPreview, VmTarget, WeeklyCleanupReview } from "@vmc/shared";
import { describe, it, expect, vi } from "vitest";
import { cleanupTargetKey, createWeeklyCleanupController } from "./weeklyCleanupController";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const target = { host: "test-pc", user: "dev" };
const other = { host: "other-pc", user: "dev" };
const scanResponse: CleanupPreview = {
  status: "ready",
  caches: [
    { id: "npm", state: "measured", bytes: 1024 },
    { id: "pip", state: "missing" },
    { id: "nodeGyp", state: "missing" },
  ],
  freeBytes: 4 * 1024 ** 3,
};

function fixture() {
  let now = 42;
  let selection: { target: VmTarget; name: string } | null = { target, name: "Dev PC" };
  const data = new Map<string, WeeklyCleanupReview>();
  const deps = {
    now: () => now,
    selection: () => selection,
    scan: vi.fn<(target: VmTarget) => Promise<CleanupPreview>>().mockResolvedValue(scanResponse),
    read: async (host: VmTarget) => data.get(cleanupTargetKey(host)) ?? null,
    save: vi.fn(async (host: VmTarget, review: WeeklyCleanupReview) => { data.set(cleanupTargetKey(host), review); }),
    notify: vi.fn(),
  };
  return {
    deps,
    controller: createWeeklyCleanupController(deps),
    at: (value: number) => { now = value; },
    select: (value: VmTarget | null) => { selection = value === null ? null : { target: value, name: "Dev PC" }; },
  };
}

describe("weekly WSL cleanup review", () => {
  it("retains the review for Storage and notifies only after a week, even after restart", async () => {
    const f = fixture();
    await f.controller.tick();
    expect(await f.controller.read(target)).toEqual({ at: 42, caches: scanResponse.caches, freeBytes: scanResponse.freeBytes });
    expect(f.deps.notify).toHaveBeenCalledOnce();
    expect(f.deps.notify).toHaveBeenCalledWith("Dev PC", expect.objectContaining({ freeBytes: 4 * 1024 ** 3 }));
    const restarted = createWeeklyCleanupController(f.deps);
    f.at(WEEK + 41);
    await restarted.tick();
    expect(f.deps.scan).toHaveBeenCalledOnce();
    f.at(WEEK + 42);
    await restarted.tick();
    expect(f.deps.notify).toHaveBeenCalledTimes(2);
    expect(await restarted.read(other)).toBeNull();
  });

  it("does nothing without an active, opted-in PC and does not notify after switching", async () => {
    const f = fixture();
    f.select(null);
    await f.controller.tick();
    expect(f.deps.scan).not.toHaveBeenCalled();
    f.select(target);
    f.deps.scan.mockImplementationOnce(async () => {
      f.select(other);
      return scanResponse;
    });
    await f.controller.tick();
    expect(f.deps.notify).not.toHaveBeenCalled();
    expect(f.deps.save).toHaveBeenCalledWith(target, expect.anything());
    expect(await f.controller.read(other)).toBeNull();
  });

  it("saves a manual review without sending a duplicate reminder", async () => {
    const f = fixture();
    await expect(f.controller.manual(target)).resolves.toEqual(scanResponse);
    await f.controller.tick();
    expect(f.deps.scan).toHaveBeenCalledOnce();
    expect(f.deps.notify).not.toHaveBeenCalled();
  });

  it("does not notify or mark partial or offline results complete, and retries at most hourly", async () => {
    const f = fixture();
    f.deps.scan.mockResolvedValueOnce({ status: "unavailable", reason: "offline" })
      .mockResolvedValueOnce({ status: "ready", caches: [{ id: "npm", state: "skipped" }] });
    await f.controller.tick();
    f.at(HOUR + 41);
    await f.controller.tick();
    expect(f.deps.scan).toHaveBeenCalledOnce();
    f.at(HOUR + 42);
    await f.controller.tick();
    expect(f.deps.notify).not.toHaveBeenCalled();
    expect(f.deps.save).not.toHaveBeenCalled();
    expect(await f.controller.read(target)).toBeNull();
    f.at(2 * HOUR + 42);
    await f.controller.tick();
    expect(f.deps.notify).toHaveBeenCalledOnce();
  });

  it("does not raise a reminder if the review could not be saved", async () => {
    const f = fixture();
    f.deps.save.mockRejectedValueOnce(new Error("read-only"));
    await f.controller.tick();
    expect(f.deps.notify).not.toHaveBeenCalled();
  });

  it("does not notify if a manual scan joins the automatic one in progress", async () => {
    const f = fixture();
    let entered!: () => void;
    let complete!: (result: CleanupPreview) => void;
    const probeStarted = new Promise<void>((resolve) => { entered = resolve; });
    f.deps.scan.mockImplementationOnce(() => new Promise((resolve) => {
      complete = resolve;
      entered();
    }));
    const running = f.controller.tick();
    await probeStarted;
    const manual = f.controller.manual(target);
    complete(scanResponse);
    await Promise.all([running, manual, f.controller.tick()]);
    expect(f.deps.scan).toHaveBeenCalledOnce();
    expect(f.deps.notify).not.toHaveBeenCalled();
  });
});
