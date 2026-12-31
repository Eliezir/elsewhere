import type { WakeCheckResult, WakeResult } from "@vmc/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WAKE_RECONNECT_TIMEOUT_MS, wakeThenWaitForConnection, waitForWakeConnection } from "./wakeReconnect";

type Check = () => Promise<WakeCheckResult>;
type Send = () => Promise<WakeResult>;
const packetSent = { ok: true, alexa: false, helper: false, error: null } as const;
const unconfirmed = { status: "unconfirmed", message: "Starting", retryable: true } as const;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("sending a local wake request and checking SSH", () => {
  it("sends only once, then checks until a fresh SSH response arrives", async () => {
    const send = vi.fn<Send>().mockResolvedValue(packetSent);
    const onPacketSent = vi.fn();
    const check = vi.fn<Check>()
      .mockImplementationOnce(async () => {
        expect(onPacketSent).toHaveBeenCalledOnce();
        return unconfirmed;
      })
      .mockResolvedValueOnce({ status: "confirmed" });
    const result = wakeThenWaitForConnection(send, check, new AbortController().signal, onPacketSent);
    await vi.advanceTimersByTimeAsync(4_000);
    await expect(result).resolves.toEqual({ status: "confirmed" });
    expect(send).toHaveBeenCalledOnce();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ ok: false, alexa: false, helper: false, error: "fixture" }, "fixture"],
    [{ ok: false, alexa: false, helper: false, error: null }, "Couldn't send the wake request."],
  ])("doesn't check SSH when nothing was sent, and says why", async (packet, message) => {
    const check = vi.fn<Check>();
    const onPacketSent = vi.fn();
    await expect(wakeThenWaitForConnection(vi.fn<Send>().mockResolvedValue(packet), check, new AbortController().signal, onPacketSent))
      .resolves.toEqual({ status: "send-failed", message });
    expect(check).not.toHaveBeenCalled();
    expect(onPacketSent).not.toHaveBeenCalled();
  });

  it("returns a recoverable send failure when the operation rejects", async () => {
    const check = vi.fn<Check>();
    const onPacketSent = vi.fn();
    const send = vi.fn<Send>().mockRejectedValue(new Error("fixture"));
    await expect(wakeThenWaitForConnection(send, check, new AbortController().signal, onPacketSent))
      .resolves.toMatchObject({ status: "send-failed" });
    expect(check).not.toHaveBeenCalled();
    expect(onPacketSent).not.toHaveBeenCalled();
  });

  it("discards a packet result after switching away during send", async () => {
    const controller = new AbortController();
    let complete!: (result: WakeResult) => void;
    const send = vi.fn<Send>().mockImplementation(() => new Promise((resolve) => { complete = resolve; }));
    const check = vi.fn<Check>();
    const onPacketSent = vi.fn();
    const result = wakeThenWaitForConnection(send, check, controller.signal, onPacketSent);
    controller.abort();
    complete(packetSent);
    await expect(result).resolves.toEqual({ status: "cancelled" });
    expect(check).not.toHaveBeenCalled();
    expect(onPacketSent).not.toHaveBeenCalled();
  });

  it("doesn't send a packet for an already-disposed view", async () => {
    const send = vi.fn<Send>();
    const check = vi.fn<Check>();
    await expect(wakeThenWaitForConnection(send, check, AbortSignal.abort(), vi.fn()))
      .resolves.toEqual({ status: "cancelled" });
    expect(send).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
  });
});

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

  it("bounds repeated failures to three minutes without claiming a wake outcome", async () => {
    const check = vi.fn<Check>().mockResolvedValue(unconfirmed);
    const result = waitForWakeConnection(check, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(WAKE_RECONNECT_TIMEOUT_MS);
    await expect(result).resolves.toMatchObject({ status: "unconfirmed", message: expect.stringContaining("within 3 minutes") });
    expect(check).toHaveBeenCalledTimes(45);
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
