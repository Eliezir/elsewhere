import { describe, expect, it } from "vitest";
import { isNavId, NAV_ITEMS } from "./nav";

describe("focused desktop navigation", () => {
  it("keeps Storage and Dev Preview without exposing Worktrees", () => {
    expect(NAV_ITEMS.map(({ id }) => id)).toEqual(["overview", "storage", "devPreview", "settings"]);
    expect(isNavId("worktrees")).toBe(false);
    expect(isNavId("devPreview")).toBe(true);
    expect(isNavId("storage")).toBe(true);
  });
});
