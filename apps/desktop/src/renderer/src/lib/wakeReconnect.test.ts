import type { WakeCheckResult } from "@vmc/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAKE_RECONNECT_TIMEOUT_MS, waitForWakeConnection } from "./wakeReconnect";

type Check = () => Promise<WakeCheckResult>;
const unconfirmed = { status: "unconfirmed", message: "Starting", retryable: true } as const;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("waiting for the selected host's wake connection", () => {
  it("makes fresh checks in sequence, then stops on confirmed SSH", async () => {
    const controller = new AbortController();
    const check = vi.fn<Check>().mockResolvedValueOnce(unconfirmed).mockResolvedValueOnce({ status: "confirmed" });
    const result = waitForWakeConnection(check, controller.signal);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_999);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ status: "confirmed" });
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it.each([
    { status: "approval", url: "https://login.tailscale.com/a/fixture" },
    { status: "unconfirmed", message: "Host identity could not be checked" },
    { status: "unconfirmed", message: "The selected host changed" },
  ] as const)("does not retry $status when user attention is needed", async (outcome) => {
    const check = vi.fn<Check>().mockResolvedValue(outcome);
    await expect(waitForWakeConnection(check, new AbortController().signal)).resolves.toEqual(outcome);
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("stops when the user cancels or changes profile and ignores an in-flight reply", async () => {
    let report!: (result: WakeCheckResult) => void;
    const check = vi.fn<Check>().mockImplementation(() => new Promise((resolve) => { report = resolve; }));
    const controller = new AbortController();
    const result = waitForWakeConnection(check, controller.signal);
    controller.abort();
    await expect(result).resolves.toEqual({ status: "cancelled" });
    report({ status: "confirmed" });
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    expect(check).toHaveBeenCalledOnce();
  });

  it("bounds repeated failures to one minute without claiming a wake outcome", async () => {
    const check = vi.fn<Check>().mockResolvedValue(unconfirmed);
    const result = waitForWakeConnection(check, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    await expect(result).resolves.toMatchObject({ status: "unconfirmed", message: expect.stringContaining("wake state is unknown") });
    expect(check).toHaveBeenCalledTimes(15);
  });

  it("times out an unresolved check and ignores any later reply", async () => {
    let report!: (result: WakeCheckResult) => void;
    const check = vi.fn<Check>().mockImplementation(() => new Promise((resolve) => { report = resolve; }));
    const result = waitForWakeConnection(check, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    await expect(result).resolves.toMatchObject({ status: "unconfirmed" });
    expect(check).toHaveBeenCalledOnce();
    report({ status: "confirmed" });
  });

  it("never starts a cancelled watch or repeats an unavailable bridge", async () => {
    const check = vi.fn<Check>().mockRejectedValue(new Error("Cloud-only fixture"));
    await expect(waitForWakeConnection(check, AbortSignal.abort())).resolves.toEqual({ status: "cancelled" });
    expect(check).not.toHaveBeenCalled();
    await expect(waitForWakeConnection(check, new AbortController().signal)).resolves.toMatchObject({ status: "unconfirmed" });
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    expect(check).toHaveBeenCalledOnce();
  });
});
