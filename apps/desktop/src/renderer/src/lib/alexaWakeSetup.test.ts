import type { LinkStatus } from "@vmc/shared";
import { describe, expect, it } from "vitest";
import { alexaSshReadiness } from "./alexaWakeSetup";

const pc = { id: "home-pc", host: " pc-wsl ", user: " dev " };
const link: LinkStatus = {
  state: "ok",
  profileId: pc.id,
  target: { host: "pc-wsl", user: "dev" },
  approvalUrl: null,
  message: null,
};

describe("Alexa follow-up SSH setup", () => {
  it("asks for a valid target before relying on any previous result", () => {
    expect(alexaSshReadiness(pc, false, link)).toBe("needs-target");
  });

  it("reports an SSH result, not a wake outcome", () => {
    expect(alexaSshReadiness(pc, true, link)).toBe("responded");
    expect(alexaSshReadiness(pc, true, { ...link, state: "approval" })).toBe("approval");
    expect(alexaSshReadiness(pc, true, { ...link, state: "offline" })).toBe("no-response");
    expect(alexaSshReadiness(pc, true, { ...link, state: "unknown" })).toBe("unchecked");
  });

  it("rejects another or unidentified profile even with the same SSH target", () => {
    expect(alexaSshReadiness(pc, true, { ...link, profileId: "other" })).toBe("unchecked");
    expect(alexaSshReadiness(pc, true, { ...link, profileId: undefined })).toBe("unchecked");
  });

  it("does not carry results over to a changed host or SSH user", () => {
    expect(alexaSshReadiness(pc, true, { ...link, target: { host: "other", user: "dev" } })).toBe("unchecked");
    expect(alexaSshReadiness(pc, true, { ...link, target: { host: "pc-wsl", user: "other" } })).toBe("unchecked");
    expect(alexaSshReadiness(pc, true, { ...link, target: null })).toBe("unchecked");
  });
});
