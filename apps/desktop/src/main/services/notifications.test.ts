import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeeklyCleanupReview } from "@vmc/shared";

const native = vi.hoisted(() => ({
  supported: true,
  onShow: () => undefined as void,
  onClose: () => undefined as void,
  last: null as EventEmitter | null,
}));

vi.mock("electron", () => ({
  Notification: class extends EventEmitter {
    static isSupported() { return native.supported; }
    constructor() {
      super();
      native.last = this;
    }
    show() { native.onShow(); }
    close() { native.onClose(); }
  },
}));

vi.mock("./prefs", () => ({ getPrefs: vi.fn() }));

import { installNotifications, sendTestNotification, sendWeeklyCleanupNotification } from "./notifications";

describe("native notification results", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.supported = true;
    native.last = null;
    native.onShow = () => undefined;
    native.onClose = () => undefined;
  });

  afterEach(() => {
    native.last?.emit("close");
    vi.useRealTimers();
  });

  it("does not report success until the system reports display", async () => {
    const result = sendTestNotification();
    await vi.advanceTimersByTimeAsync(50);
    const early = vi.fn();
    void result.then(early);
    await Promise.resolve();
    expect(early).not.toHaveBeenCalled();
    native.last?.emit("show");
    await expect(result).resolves.toBe("shown");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports unsupported without creating a native notification", async () => {
    native.supported = false;
    await expect(sendTestNotification()).resolves.toBe("unsupported");
    expect(native.last).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports native failure without waiting for the deadline", async () => {
    native.onShow = () => { native.last?.emit("failed"); };
    await expect(sendTestNotification()).resolves.toBe("failed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disposes a silent test at the deadline without processing late clicks", async () => {
    const open = vi.fn();
    installNotifications(open);
    native.onClose = vi.fn();
    const result = sendTestNotification();
    expect(native.last?.listenerCount("click")).toBe(1);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(result).resolves.toBe("unconfirmed");
    expect(native.onClose).toHaveBeenCalledOnce();
    expect(native.last?.listenerCount("click")).toBe(0);
    native.last?.emit("click");
    expect(open).not.toHaveBeenCalled();
  });

  it("reports a synchronous native exception as failure", async () => {
    native.onShow = () => { throw new Error("not delivered"); };
    await expect(sendTestNotification()).resolves.toBe("failed");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("still routes a weekly review click to Storage", () => {
    const open = vi.fn();
    installNotifications(open);
    const review: WeeklyCleanupReview = {
      at: 1,
      freeBytes: null,
      caches: [{ id: "npm", state: "measured", bytes: 1 }],
    };
    sendWeeklyCleanupNotification("Fixture", review);
    native.last?.emit("click");
    expect(open).toHaveBeenCalledWith("storage");
  });
});
