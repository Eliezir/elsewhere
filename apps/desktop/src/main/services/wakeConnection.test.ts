import { describe, expect, it, vi } from "vitest";
import { checkWakeConnection } from "./wakeConnection";
import type { runLocal } from "./ssh";

const target = { host: "home-pc", user: "fixture" };
const selected = () => target;

describe("read-only wake connection check", () => {
  it("opens one fresh, target-bound SSH session and requires its exact marker", async () => {
    const run = vi.fn<typeof runLocal>(async (_program, args) => ({
      code: 0, stderr: "", stdout: `hello\r\n${args.at(-1)?.replace(/^echo /, "")}\r\n`,
    }));
    await expect(checkWakeConnection(target, selected, run)).resolves.toEqual({ status: "confirmed" });
    expect(run).toHaveBeenCalledOnce();
    const [program, args, options] = run.mock.calls[0]!;
    expect(program).toBe("ssh");
    expect(args).toEqual(expect.arrayContaining(["StrictHostKeyChecking=yes", "ControlPath=none", "ClearAllForwardings=yes", "ForwardAgent=no"]));
    expect(args.slice(-3)).toEqual(["--", "fixture@home-pc", expect.stringMatching(/^echo ELSEWHERE_SSH_READY_[0-9a-f-]+$/)]);
    expect(options).toEqual({ timeout: 12_000, stopOnApproval: true, maxOutputBytes: 16 * 1024 });
    await expect(checkWakeConnection(target, selected, run)).resolves.toEqual({ status: "confirmed" });
    expect(run.mock.calls[1]?.[1].at(-1)).not.toEqual(args.at(-1));
  });

  it("requires the live selection to match before and after the check", async () => {
    const run = vi.fn<typeof runLocal>(async (_program, args) => ({ code: 0, stderr: "", stdout: args.at(-1)?.slice(5) ?? "" }));
    await expect(checkWakeConnection(target, () => null, run)).resolves.toMatchObject({ status: "unconfirmed" });
    expect(run).not.toHaveBeenCalled();
    let reads = 0;
    await expect(checkWakeConnection(target, () => (++reads === 1 ? target : { ...target, host: "other-pc" }), run))
      .resolves.toMatchObject({ status: "unconfirmed", message: expect.stringContaining("changed") });
    expect(run).toHaveBeenCalledOnce();
  });

  it("distinguishes Tailscale approval, rejecting arbitrary and forged URLs", async () => {
    const make = (url: string) => vi.fn<typeof runLocal>().mockResolvedValue({
      code: 255, stdout: "", stderr: `Tailscale SSH requires an additional check: ${url}`,
    });
    const url = "https://login.tailscale.com/a/fixture";
    await expect(checkWakeConnection(target, selected, make(url))).resolves.toEqual({ status: "approval", url });
    await expect(checkWakeConnection(target, selected, make("https://tailscale.com.evil.example/"))).resolves.toMatchObject({ status: "unconfirmed" });
  });

  it.each([0, null, 255])("doesn't infer wake from a missing marker (exit %s)", async (code) => {
    const run = vi.fn<typeof runLocal>().mockResolvedValue({ code, stderr: "", stdout: "another server message" });
    await expect(checkWakeConnection(target, selected, run)).resolves.toMatchObject({ status: "unconfirmed" });
  });

  it("keeps host-key failure separate from confirmation and doesn't auto-trust it", async () => {
    const run = vi.fn<typeof runLocal>().mockResolvedValue({ code: 255, stderr: "Host key verification failed.", stdout: "" });
    await expect(checkWakeConnection(target, selected, run)).resolves.toMatchObject({ status: "unconfirmed", message: expect.stringContaining("host key") });
  });

  it("marks only reconnectable failures for the user's bounded wait", async () => {
    for (const [code, stderr, retryable] of [
      [255, "Connection refused", true],
      [null, "", true],
      [255, "Permission denied (publickey).", undefined],
      [255, "Host key verification failed.", undefined],
      [0, "", undefined],
      [null, "Process output exceeded the limit.", undefined],
      [null, "spawn ssh ENOENT", undefined],
    ] as const) {
      const run = vi.fn<typeof runLocal>().mockResolvedValue({ code, stderr, stdout: "" });
      const result = await checkWakeConnection(target, selected, run);
      expect(result.status).toBe("unconfirmed");
      if (result.status === "unconfirmed") expect(result.retryable).toBe(retryable);
    }
  });

  it("reports an unavailable subprocess without leaking arbitrary error output", async () => {
    const run = vi.fn<typeof runLocal>().mockRejectedValue(new Error("fixture private path"));
    await expect(checkWakeConnection(target, selected, run)).resolves.toMatchObject({
      status: "unconfirmed", message: expect.not.stringContaining("fixture private path"),
    });
  });
});
