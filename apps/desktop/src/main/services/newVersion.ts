import { app } from "electron";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createVersionCheck, installerName, RELEASES } from "./newVersionCheck";
import { notifyNewVersion } from "./notifications";

const FIRST_CHECK_MS = 60_000;
const CHECK_MS = 12 * 60 * 60_000;

const toldFile = () => join(app.getPath("userData"), "new-version-told");
const check = createVersionCheck({
  current: () => app.getVersion(),
  // An Intel build that runs translated on Apple silicon gets the faster one.
  installer: (version) => installerName(version, process.platform, app.runningUnderARM64Translation ? "arm64" : process.arch),
  async load() {
    const response = await fetch(`https://api.github.com/repos/${RELEASES}/releases/latest`, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(15_000) });
    return response.ok ? response.json() : null;
  },
  told: () => readFile(toldFile(), "utf8").catch(() => ""),
  tell: async (version, current) => {
    await writeFile(toldFile(), version);
    notifyNewVersion(version, current);
  },
});
export const newVersion = check.found;

let timers: ReturnType<typeof setTimeout>[] = [];
export function startVersionCheck(): void {
  if (timers.length > 0) return;
  const look = () => void check.look().catch(() => undefined);
  timers = [setTimeout(look, FIRST_CHECK_MS), setInterval(look, CHECK_MS)];
}
export function stopVersionCheck(): void {
  timers.forEach(clearTimeout);
  timers = [];
}
