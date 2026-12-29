import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createVoiceMonkeyStore } from "./voiceMonkeyStore";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "voice-monkey-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("keeps one key per PC in a file only this user can read", () => {
  const file = join(dir, "keys.json");
  const store = createVoiceMonkeyStore(file);
  store.set("pc", { device: "wake-pc", token: "fixture" });
  store.set("other", { device: "wake-other", token: "fixture-2" });
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  store.remove("other");
  const reopened = createVoiceMonkeyStore(file);
  expect(reopened.get("pc")).toEqual({ device: "wake-pc", token: "fixture" });
  expect(reopened.get("other")).toBeNull();
  expect(readFileSync(file, "utf8")).not.toContain("fixture-2");
});

it.each(["not json", "null", '{"version":2,"keys":{"pc":{"device":"a","token":"b"}}}', '{"version":1,"keys":{"pc":{"device":"a"}}}'])("starts empty from an unusable file (%s)", (text) => {
  const file = join(dir, "keys.json");
  writeFileSync(file, text);
  expect(createVoiceMonkeyStore(file).get("pc")).toBeNull();
});
