import { BrowserWindow, session } from "electron";
import { randomUUID } from "node:crypto";
import type { DevPreviewList, DevPreviewOpen, DevPreviewRequest, VmTarget } from "@vmc/shared";
import { getForwardConfig, getForwardRevision } from "./forwardLoop";
import { targetForwardPort, setForward } from "./forwards";
import { runSsh } from "./ssh";
import { DEV_PREVIEW_SCRIPT, parseDevPreviewList } from "./devPreviewDiscovery";

function selected(target: VmTarget, revision: number): boolean {
  const current = getForwardConfig();
  return revision === getForwardRevision() && current.kind === "pc" && current.target?.host === target.host && current.target.user === target.user;
}

export async function listDevPreviews(): Promise<DevPreviewList> {
  const revision = getForwardRevision();
  const config = getForwardConfig();
  if (config.kind !== "pc" || !config.target) return { status: "unavailable", message: "Select your Windows/WSL host first." };
  const { target } = config;
  const result = await runSsh(target, DEV_PREVIEW_SCRIPT, { timeout: 32_000, maxOutputBytes: 200_000 });
  if (!selected(target, revision)) return { status: "unavailable", message: "The selected host changed. Scan again." };
  const candidates = result.code === 0 ? parseDevPreviewList(result.stdout) : null;
  if (!candidates) return { status: "unavailable", message: "Could not scan the WSL host. Check SSH and make sure ss, curl and git are available." };
  return { status: "ready", target, candidates };
}

function rendererUrl(local: number): URL {
  return new URL(`http://127.0.0.1:${local}/`);
}

/** Preview only the renderer. Never load a project main, preload or privileged bridge. */
export async function openDevPreview({ target, candidate }: DevPreviewRequest): Promise<DevPreviewOpen> {
  const revision = getForwardRevision();
  if (!selected(target, revision)) return { status: "unavailable", message: "The selected host changed. Scan again." };
  const offer = await listDevPreviews();
  if (!selected(target, revision) || offer.status !== "ready" || offer.target.host !== target.host || offer.target.user !== target.user ||
      !offer.candidates.some((item) => item.port === candidate.port && item.pid === candidate.pid && item.cwd === candidate.cwd)) {
    return { status: "unavailable", message: "This preview changed or stopped. Scan again." };
  }
  await setForward(target, candidate.port, true);
  for (let i = 0; i < 8 && selected(target, revision); i++) {
    const port = targetForwardPort(target, candidate.port);
    if (port !== null) {
      const origin = rendererUrl(port);
      const available = await fetch(new URL("/@vite/client", origin), {
        signal: AbortSignal.timeout(700), redirect: "error",
      }).then((response) => {
        // A GET, because older Vite versions answer HEAD with the app's HTML page. Only the headers matter.
        void response.body?.cancel().catch(() => undefined);
        return response.ok && /javascript/i.test(response.headers.get("content-type") ?? "");
      }, () => false);
      if (available && selected(target, revision) && targetForwardPort(target, candidate.port) === port) {
        const partition = session.fromPartition(`elsewhere-preview-${randomUUID()}`);
        partition.setPermissionCheckHandler(() => false);
        partition.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        partition.on("will-download", (event) => event.preventDefault());
        // Only this loopback HTTP/WS origin is needed for an isolated UI preview and HMR.
        partition.webRequest.onBeforeRequest((details, callback) => {
          const allowed = details.url.startsWith(origin.origin + "/") || details.url.startsWith(`ws://127.0.0.1:${port}/`);
          callback({ cancel: !allowed });
        });
        const window = new BrowserWindow({
          width: 1100, height: 760, title: `Dev Preview · ${candidate.cwd.split("/").at(-1) ?? "Electron"}`, show: false,
          webPreferences: { session: partition, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false },
        });
        const denyExternal = (event: { preventDefault(): void }, url: string) => {
          if (!url.startsWith(origin.origin + "/")) event.preventDefault();
        };
        window.webContents.on("will-navigate", denyExternal);
        window.webContents.on("will-redirect", denyExternal);
        window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        window.once("ready-to-show", () => window.show());
        // A host switch invalidates this preview, even if another host uses the same remote port.
        const checkTarget = setInterval(() => {
          if (!selected(target, revision) || targetForwardPort(target, candidate.port) !== port) window.close();
        }, 1_000);
        window.once("closed", () => clearInterval(checkTarget));
        try {
          await window.loadURL(origin.href);
        } catch {
          window.destroy();
          return { status: "unavailable", message: "The renderer stopped before the preview could open." };
        }
        return { status: "opened" };
      }
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 200));
  }
  return { status: "unavailable", message: "The preview tunnel is not ready. Check SSH and try again." };
}
