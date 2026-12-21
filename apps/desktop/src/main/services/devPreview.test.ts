import { beforeEach, expect, it, vi } from "vitest";
import type { DevPreviewCandidate } from "@vmc/shared";
import { openDevPreview, listDevPreviews } from "./devPreview";

const f = vi.hoisted(() => ({
  host: { host: "pc", user: "dev" },
  runSsh: vi.fn(),
  setForward: vi.fn(async () => {}),
  targetForwardPort: vi.fn((_target, remote: number) => remote + 100),
  loadURL: vi.fn<(url: string) => Promise<void>>().mockResolvedValue(undefined),
  permissions: vi.fn(),
  downloads: vi.fn(),
  filters: vi.fn(),
  config: vi.fn(),
  revision: vi.fn(() => 0),
  windows: [] as unknown[],
  partitions: [] as string[],
}));

vi.mock("./forwardLoop", () => ({ getForwardConfig: f.config, getForwardRevision: f.revision }));
vi.mock("./ssh", () => ({ runSsh: f.runSsh }));
vi.mock("./forwards", () => ({ setForward: f.setForward, targetForwardPort: f.targetForwardPort }));
vi.mock("electron", () => ({
  session: {
    fromPartition: (partition: string) => {
      f.partitions.push(partition);
      return { setPermissionCheckHandler: f.permissions, setPermissionRequestHandler: f.permissions, on: f.downloads, webRequest: { onBeforeRequest: f.filters } };
    },
  },
  BrowserWindow: class {
    constructor(config: unknown) { f.windows.push(config); }
    close = vi.fn();
    once = vi.fn((event: string, callback: () => void) => { if (event === "closed") callback(); });
    loadURL = f.loadURL;
    webContents = { on: vi.fn(), setWindowOpenHandler: vi.fn() };
  },
}));

const entries: DevPreviewCandidate[] = [
  { port: 5173, pid: 81, cwd: "/home/dev/apresenta", gitRef: { kind: "branch", name: "feat/preview" } },
  { port: 5174, pid: 82, cwd: "/home/dev/adt", gitRef: { kind: "detached", commit: "a1b2c3d4e5f6" } },
];
const row = ({ port, pid, cwd, gitRef }: DevPreviewCandidate) => [
  port, pid, Buffer.from(cwd).toString("base64"), gitRef.kind,
  gitRef.kind === "branch" ? Buffer.from(gitRef.name).toString("base64") : gitRef.kind === "detached" ? gitRef.commit : "-",
].join("\t");
beforeEach(() => {
  vi.clearAllMocks();
  f.config.mockReturnValue({ target: f.host, kind: "pc" });
  f.runSsh.mockResolvedValue({ code: 0, stdout: `ELSEWHERE_ELECTRON_PREVIEWS_V2\n${entries.map(row).join("\n")}\n` });
  f.windows.length = 0;
  f.partitions.length = 0;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { headers: { "Content-Type": "text/javascript" } })));
});

it("scans without opening anything and gives each selected renderer a separate sandbox and loopback port", async () => {
  expect(await listDevPreviews()).toEqual({ status: "ready", target: f.host, candidates: entries });
  expect(f.setForward).not.toHaveBeenCalled();
  expect(f.windows).toHaveLength(0);
  for (const candidate of entries) {
    expect(await openDevPreview({ target: f.host, candidate })).toEqual({ status: "opened" });
    expect(f.setForward).toHaveBeenCalledWith(f.host, candidate.port, true);
  }
  expect(f.loadURL.mock.calls).toEqual([["http://127.0.0.1:5273/"], ["http://127.0.0.1:5274/"]]);
  expect(new Set(f.partitions).size).toBe(2);
  expect(f.windows).toHaveLength(2);
  for (const options of f.windows) {
    expect(options).toMatchObject({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    expect(options).not.toHaveProperty("webPreferences.preload");
  }
});

it("rejects a stale process or an offer from another host without starting any tunnel", async () => {
  expect(await openDevPreview({ target: { host: "other", user: "dev" }, candidate: entries[0]! })).toMatchObject({ status: "unavailable" });
  expect(await openDevPreview({ target: f.host, candidate: { ...entries[0]!, pid: 999 } })).toMatchObject({ status: "unavailable" });
  expect(f.setForward).not.toHaveBeenCalled();
  expect(f.windows).toHaveLength(0);
});

it("discards results after switching away and back to the same target", async () => {
  const pending = listDevPreviews();
  f.revision.mockReturnValue(2);
  expect(await pending).toMatchObject({ status: "unavailable" });
});

it("opens projects on older Vite versions, which answer HEAD with the app's HTML page", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_url: URL, init?: RequestInit) =>
    new Response(null, { headers: { "Content-Type": init?.method === "HEAD" ? "text/html" : "text/javascript" } })));
  expect(await openDevPreview({ target: f.host, candidate: entries[0]! })).toEqual({ status: "opened" });
});
