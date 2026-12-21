import { describe, expect, it } from "vitest";
import { connectionLabel, connectionState, pendingLink, selectedLink } from "./connection";

const pc = { id: "new", name: "Studio", host: "studio.test", user: "dev", vmRepos: "", mac: "" };
const target = { host: pc.host, user: pc.user };
const online = { ...pendingLink, target, profileId: pc.id, state: "ok" as const };

describe("host-specific link state", () => {
  it("separates all five states and never derives reachability from Tailscale", () => {
    expect(connectionState({ ...pc, host: "" }, online)).toBe("empty");
    expect(connectionState(pc, pendingLink)).toBe("checking");
    for (const state of ["ok", "approval", "offline"] as const) expect(connectionState(pc, { ...online, state })).toBe(state);
  });
  it("tells sleep from a lost connection", () => {
    const at = new Date().setHours(9, 5, 0, 0);
    const asleep = { ...online, state: "offline" as const, sleep: { state: "asleep" as const, at } };
    expect(connectionState(pc, asleep)).toBe("asleep");
    expect(connectionLabel("asleep", asleep)).toMatch(/^Asleep since 9:05/);
    expect(connectionLabel("asleep", { ...asleep, sleep: { state: "probably", at: null } })).toBe("Probably asleep");
    expect(connectionState(pc, { ...asleep, sleep: null })).toBe("offline");
    expect(connectionLabel("ok", { ...online, sleep: { state: "soon", at } })).toBe("Going to sleep…");
  });
  it.each([{ host: "other" }, { user: "other" }, { id: "other" }])("hides approval, metrics and wake after a profile change %j", (change) => {
    expect(selectedLink({ ...pc, ...change }, { ...online, state: "approval", approvalUrl: "https://login.tailscale.com/a/test", canWake: true })).toEqual(pendingLink);
  });
  it("never accepts an unbound success", () => {
    expect(connectionState(pc, { ...online, target: null })).toBe("checking");
  });
});
