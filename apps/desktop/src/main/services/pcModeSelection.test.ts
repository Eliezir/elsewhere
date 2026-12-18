import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPcModeSelectionStore } from "./pcModeSelection";

let folder: string;
let settings: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "elsewhere-mode-test-"));
  settings = join(folder, "settings");
});
afterEach(async () => { await rm(folder, { recursive: true, force: true }); });

describe("Windows local operating mode selection", () => {
  it("defaults to Unknown, persists explicit Work and Game across instances, and can restore Unknown", async () => {
    const first = createPcModeSelectionStore("win32", settings, () => 100);
    expect(await first.get()).toEqual({ status: "ready", record: null });
    expect(await first.set("work")).toEqual({
      status: "ready", record: { version: 1, source: "local-user-selection", mode: "work", selectedAtMs: 100 },
    });
    const restarted = createPcModeSelectionStore("win32", settings, () => 200);
    expect(await restarted.get()).toMatchObject({ status: "ready", record: { mode: "work", selectedAtMs: 100 } });
    expect(await restarted.set("game")).toMatchObject({ status: "ready", record: { mode: "game", selectedAtMs: 200 } });
    expect(await first.get()).toMatchObject({ status: "ready", record: { mode: "game" } });
    await restarted.set("unknown");
    expect(await first.get()).toMatchObject({ status: "ready", record: { mode: "unknown" } });
    expect(await readdir(settings)).toEqual(["work-mode-v1.json"]);
  });

  it("serializes rapid changes and reports the last committed selection", async () => {
    const store = createPcModeSelectionStore("win32", settings);
    const work = store.set("work");
    const game = store.set("game");
    const read = store.get();
    expect(await work).toMatchObject({ status: "ready", record: { mode: "work" } });
    expect(await game).toMatchObject({ status: "ready", record: { mode: "game" } });
    expect(await read).toMatchObject({ status: "ready", record: { mode: "game" } });
  });

  it("does not treat a legacy Work record, malformed record or oversized file as a verified selection", async () => {
    await mkdir(settings);
    const record = join(settings, "work-mode-v1.json");
    const store = createPcModeSelectionStore("win32", settings);
    for (const content of ['{"version":1,"mode":"work"}', "broken", "x".repeat(1025)]) {
      await writeFile(record, content);
      expect(await store.get()).toEqual({ status: "unavailable", reason: "read" });
    }
    expect(await store.set("work")).toMatchObject({ status: "ready", record: { mode: "work" } });
  });

  it("retains previous state on invalid selection; does not write on a non-Windows platform", async () => {
    const windows = createPcModeSelectionStore("win32", settings);
    await windows.set("game");
    const previous = await readFile(join(settings, "work-mode-v1.json"), "utf8");
    expect(await windows.set("dev")).toEqual({ status: "unavailable", reason: "invalid-selection" });
    const mac = createPcModeSelectionStore("darwin", settings);
    expect(await mac.get()).toEqual({ status: "unsupported" });
    expect(await mac.set("work")).toEqual({ status: "unsupported" });
    expect(await readFile(join(settings, "work-mode-v1.json"), "utf8")).toBe(previous);
  });

  it("returns an error and removes the staging file when publishing fails", async () => {
    await mkdir(join(settings, "work-mode-v1.json"), { recursive: true });
    expect(await createPcModeSelectionStore("win32", settings).set("work")).toEqual({ status: "unavailable", reason: "write" });
    expect(await readdir(settings)).toEqual(["work-mode-v1.json"]);
  });
});
