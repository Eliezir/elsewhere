import { ALL_FEATURES } from "@vmc/shared";
import { describe, expect, it } from "vitest";
import { isNavId, NAV_ITEMS, visibleNav } from "./nav";

describe("focused desktop navigation", () => {
  it("keeps Storage and Dev Preview without exposing Worktrees", () => {
    expect(NAV_ITEMS.map(({ id }) => id)).toEqual(["overview", "devPreview", "storage", "settings"]);
    expect(isNavId("worktrees")).toBe(false);
    expect(isNavId("devPreview")).toBe(true);
    expect(isNavId("storage")).toBe(true);
  });

  it("leaves out the pages of features that are off", () => {
    const ids = (features: Partial<typeof ALL_FEATURES>) => visibleNav({ ...ALL_FEATURES, ...features }).map(({ id }) => id);
    expect(ids({})).toEqual(["overview", "devPreview", "storage", "settings"]);
    expect(ids({ devPreview: false, lights: false })).toEqual(["overview", "storage", "settings"]);
    expect(ids({ devPreview: false, cleanup: false })).toEqual(["overview", "settings"]);
  });
});
