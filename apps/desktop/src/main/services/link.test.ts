import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: { getAllWindows: () => [] } }));

const { linkTooltip } = await import("./link");

describe("linkTooltip", () => {
  it("says what is wrong", () => {
    expect(linkTooltip({ state: "approval", approvalUrl: "https://x", message: null })).toContain("approval");
    expect(linkTooltip({ state: "offline", approvalUrl: null, message: null })).toContain("can't reach");
    expect(linkTooltip({ state: "ok", approvalUrl: null, message: null })).toContain("connected");
  });
});
