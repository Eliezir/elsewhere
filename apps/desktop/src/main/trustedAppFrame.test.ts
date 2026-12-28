import { expect, it } from "vitest";
import { isExpectedMainDocument } from "./trustedAppFrame";

it("only admits the normal app document, not the tray, alternate file or remote origin", () => {
  const file = "file:///Program%20Files/Elsewhere/out/renderer/index.html";
  expect(isExpectedMainDocument(file + "?query=1#/", file)).toBe(true);
  expect(isExpectedMainDocument(file + "#/popover", file)).toBe(false);
  expect(isExpectedMainDocument(file + "#/popover", file, "#/popover")).toBe(true);
  expect(isExpectedMainDocument("file:///Downloads/index.html#/popover", file, "#/popover")).toBe(false);
  expect(isExpectedMainDocument("file:///Downloads/index.html#/", file)).toBe(false);
  const dev = "http://localhost:5173/";
  expect(isExpectedMainDocument(dev + "#/", dev)).toBe(true);
  expect(isExpectedMainDocument("http://localhost:5174/#/", dev)).toBe(false);
  expect(isExpectedMainDocument("https://example.test/#/", dev)).toBe(false);
  expect(isExpectedMainDocument("http://other@localhost:5173/#/", dev)).toBe(false);
});
