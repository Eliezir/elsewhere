import { expect, it } from "vitest";
import { parseDevPreviewList } from "./devPreviewDiscovery";

const header = "ELSEWHERE_ELECTRON_PREVIEWS_V1";
const row = (port: number, pid: number, path: string) => `${port}\t${pid}\t${Buffer.from(path).toString("base64")}`;

it("keeps two discovered worktrees on distinct WSL ports", () => {
  expect(parseDevPreviewList([header, row(5174, 82, "/home/dev/adt studio"), row(5173, 81, "/home/dev/apresenta ai"), ""].join("\n"))).toEqual([
    { port: 5173, pid: 81, cwd: "/home/dev/apresenta ai" }, { port: 5174, pid: 82, cwd: "/home/dev/adt studio" },
  ]);
});

it("distinguishes an empty scan from unreadable SSH output", () => {
  expect(parseDevPreviewList(header + "\n")).toEqual([]);
  expect(parseDevPreviewList("Permission denied")).toBeNull();
  expect(parseDevPreviewList(header + "\nport?")).toBeNull();
});

it.each([
  [row(65536, 44, "/tmp/preview")],
  [row(5173, 0, "/tmp/preview")],
  [row(5173, 44, "relative/preview")],
  [row(5173, 44, "/tmp/preview\nother")],
  [row(5173, 44, "/tmp/first"), row(5173, 45, "/tmp/second")],
])("rejects forged or ambiguous inventory entries", (...lines) => {
  expect(parseDevPreviewList([header, ...lines].join("\n"))).toBeNull();
});
