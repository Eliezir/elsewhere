import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import { DEV_PREVIEW_SCRIPT, parseDevPreviewList } from "./devPreviewDiscovery";

const header = "ELSEWHERE_ELECTRON_PREVIEWS_V2";
const row = (port: number, pid: number, path: string, ref?: string) =>
  `${port}\t${pid}\t${Buffer.from(path).toString("base64")}\t${ref ? `branch\t${Buffer.from(ref).toString("base64")}` : "unknown\t-"}`;

it("keeps two discovered worktrees on distinct WSL ports", () => {
  expect(parseDevPreviewList([header, row(5174, 82, "/home/dev/adt studio"), row(5173, 81, "/home/dev/apresenta ai", "feature/filtros"), ""].join("\n"))).toEqual([
    { port: 5173, pid: 81, cwd: "/home/dev/apresenta ai", gitRef: { kind: "branch", name: "feature/filtros" } },
    { port: 5174, pid: 82, cwd: "/home/dev/adt studio", gitRef: { kind: "unknown" } },
  ]);
});

it("distinguishes an empty scan from unreadable SSH output", () => {
  expect(parseDevPreviewList(header + "\n")).toEqual([]);
  expect(parseDevPreviewList("Permission denied")).toBeNull();
  expect(parseDevPreviewList(header + "\nport?")).toBeNull();
});

it("shows a detached commit and hides control characters without guessing a branch", () => {
  const detached = row(5174, 82, "/home/dev/adt").replace("unknown\t-", "detached\ta1b2c3d4e5f6");
  expect(parseDevPreviewList([header, row(5173, 81, "/home/dev/apresenta", "spoof\u202Emain"), detached].join("\n"))).toEqual([
    { port: 5173, pid: 81, cwd: "/home/dev/apresenta", gitRef: { kind: "unknown" } },
    { port: 5174, pid: 82, cwd: "/home/dev/adt", gitRef: { kind: "detached", commit: "a1b2c3d4e5f6" } },
  ]);
});

it.each([
  [row(65536, 44, "/tmp/preview")],
  [row(5173, 0, "/tmp/preview")],
  [row(5173, 44, "relative/preview")],
  [row(5173, 44, "/tmp/preview\nother")],
  [row(5173, 44, "/tmp/preview").replace("unknown\t-", "detached\tbogus")],
  [row(5173, 44, "/tmp/preview").replace("unknown\t-", "invented\t-")],
  [row(5173, 44, "/tmp/first"), row(5173, 45, "/tmp/second")],
])("rejects forged or ambiguous inventory entries", (...lines) => {
  expect(parseDevPreviewList([header, ...lines].join("\n"))).toBeNull();
});

const scannerAvailable = process.platform === "linux" &&
  spawnSync("sh", ["-c", "command -v python3 && command -v git && command -v ss && command -v curl"]).status === 0;

it.skipIf(!scannerAvailable)("discovers opted-in TSX renderers without admitting generic Vite, unrelated TSX, or spoofed manifests", async () => {
  const root = await mkdtemp(join(tmpdir(), "elsewhere-preview-discovery-"));
  const children: ChildProcess[] = [];

  async function launch(
    name: string,
    kind: "legacy" | "headless" | "generic" | "no-electron" | "wrong-script" | "no-hmr" | "foreign-tsx",
  ) {
    const cwd = join(root, name);
    const tsx = join(cwd, "node_modules/.pnpm/tsx@4.23.16/node_modules/tsx/dist");
    await mkdir(tsx, { recursive: true });
    await mkdir(join(cwd, "scripts"));
    const git = (...args: string[]) => {
      const result = spawnSync("git", args, { cwd, encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      return result.stdout.trim();
    };
    const branch = kind === "legacy" ? "develop" : "preview/demo";
    git("init", "--quiet", "-b", branch);
    git("-c", "user.email=fixture@example.test", "-c", "user.name=Fixture", "commit", "--quiet", "--allow-empty", "-m", "Initial");
    const detached = name === "Second Headless";
    if (detached) git("checkout", "--quiet", "--detach", "HEAD");
    const gitRef = detached
      ? { kind: "detached", commit: git("rev-parse", "--short=12", "HEAD") }
      : { kind: "branch", name: branch };
    await writeFile(join(cwd, "package.json"), JSON.stringify({
      type: "module",
      scripts: { "dev:renderer": kind === "wrong-script" ? "vite" : "tsx scripts/dev-renderer.ts" },
      ...(kind === "no-electron" ? {} : { devDependencies: { electron: "^38.0.0" } }),
    }));
    // Stub TSX runtime files, but give the real Node process the production
    // launcher argv layout, a real Git checkout, socket and HTTP response.
    await writeFile(join(tsx, "preflight.cjs"), "");
    await writeFile(join(tsx, "loader.mjs"), "");
    const entry = kind === "legacy" ? "electron-vite.js" : kind === "generic" ? "scripts/vite.mjs" : "scripts/dev-renderer.ts";
    await writeFile(join(cwd, entry), [
      'import http from "node:http";',
      'const server = http.createServer((_req, res) => res.end(' +
        JSON.stringify(kind === "no-hmr" ? "Not the Vite client" : "export function createHotContext() {}") + "));",
      'server.listen(0, "127.0.0.1", () => console.log(server.address().port));',
    ].join("\n"));
    const neededTsx = kind === "foreign-tsx"
      ? join(root, "Headless Project/node_modules/.pnpm/tsx@4.23.16/node_modules/tsx/dist")
      : tsx;
    const argv = kind === "legacy"
      ? [entry]
      : ["--require", join(neededTsx, "preflight.cjs"), "--import", pathToFileURL(join(neededTsx, "loader.mjs")).href, entry];
    const child = spawn(process.execPath, argv, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    children.push(child);
    const port = await new Promise<number>((resolve, reject) => {
      let stderr = "";
      child.stderr.on("data", (data: Buffer) => { stderr += data.toString(); });
      child.stdout.once("data", (data: Buffer) => resolve(Number(data.toString().trim())));
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error(`Fixture ${name} stopped (${code}): ${stderr}`)));
    });
    expect(port).toBeGreaterThan(0);
    return { port, pid: child.pid, cwd, gitRef };
  }

  try {
    const headless = await launch("Headless Project", "headless");
    const [headlessTwo, legacy, ...decoys] = await Promise.all([
      launch("Second Headless", "headless"),
      launch("Electron Vite", "legacy"),
      launch("Generic Vite", "generic"),
      launch("No Electron", "no-electron"),
      launch("Wrong Script", "wrong-script"),
      launch("No HMR", "no-hmr"),
      launch("Foreign TSX", "foreign-tsx"),
    ]);
    const scan = spawnSync("sh", ["-c", DEV_PREVIEW_SCRIPT], { encoding: "utf8", timeout: 20_000 });
    expect(scan.status, scan.stderr).toBe(0);
    const result = parseDevPreviewList(scan.stdout);
    expect(result).not.toBeNull();
    expect(result).toEqual(expect.arrayContaining([headless, headlessTwo, legacy]));
    for (const d of decoys) expect(result).not.toContainEqual(d);
  } finally {
    for (const child of children) child.kill();
    await rm(root, { recursive: true, force: true });
  }
}, 25_000);
