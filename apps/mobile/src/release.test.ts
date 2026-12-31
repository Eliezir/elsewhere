import { expect, it } from "vitest";
import { newestApk } from "./release";

const apk = (version: string, state = "uploaded") => ({ name: `Elsewhere-Android-${version}.apk`, state, browser_download_url: "https://example.com/other" });
const release = (tag: string, assets: unknown[], extra = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets, ...extra });
const at = (tag: string, version: string) => ({ version, url: `https://github.com/Eliezir/elsewhere/releases/download/${tag}/Elsewhere-Android-${version}.apk` });

it("finds the newest app, also when the newest release has none", () => {
  const releases = [release("v0.10.0", [{ name: "Elsewhere-0.10.0-x64.exe", state: "uploaded" }]), release("v0.9.0", [apk("0.10.0")]), release("v0.8.0", [apk("0.6.0")])];
  expect(newestApk(releases, "0.6.0")).toEqual(at("v0.9.0", "0.10.0"));
  expect(newestApk(releases, "0.9.0")).toEqual(at("v0.9.0", "0.10.0"));
  expect(newestApk(releases, "0.10.0")).toBeNull();
  expect(newestApk(releases, "1.0.0")).toBeNull();
});

it("ignores what isn't out yet, and answers that make no sense", () => {
  expect(newestApk([release("v0.9.0", [apk("0.7.0", "starter")]), release("v0.9.1", [apk("0.7.0")], { draft: true }), release("v0.9.2", [apk("0.7.0")], { prerelease: true })], "0.6.0")).toBeNull();
  expect(newestApk([null, {}, release("../x", [apk("0.7.0")]), release("v0.9.0", [null, { name: 3, state: "uploaded" }])], "0.6.0")).toBeNull();
  expect(newestApk({ message: "rate limit" }, "0.6.0")).toBeNull();
  expect(newestApk([release("v0.9.0", [apk("0.7.0")])], "")).toBeNull();
});
