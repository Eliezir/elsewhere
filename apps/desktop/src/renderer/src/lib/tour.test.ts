import { ALL_FEATURES } from "@vmc/shared";
import { expect, it } from "vitest";
import { tourStops } from "./tour";

const names = (...args: Parameters<typeof tourStops>) => tourStops(...args).map(({ target }) => /"(.+)"/.exec(target)?.[1]);
const none = { devPreview: false, cleanup: false, lights: false, keyboard: false, gaming: false };

it("only shows what someone uses", () => {
  expect(names(ALL_FEATURES, { mac: true, pc: true })).toEqual(["connection", "projects", "cleanup", "gaming", "power", "lights", "keyboard", "finish", "settings"]);
  expect(names({ ...none, cleanup: true }, { mac: true, pc: true })).toEqual(["connection", "cleanup", "power", "finish", "settings"]);
  expect(names(none, { mac: false, pc: true })).toEqual(["connection", "power", "finish", "settings"]);
});

it("leaves out the shortcuts that need a Windows PC", () => {
  expect(names(ALL_FEATURES, { mac: true, pc: false })).toEqual(["connection", "projects", "cleanup", "settings"]);
});
