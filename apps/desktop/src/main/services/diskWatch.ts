import { createCleanupRoutines, routinesFile } from "./cleanupRoutines";
import { getForwardConfig } from "./forwardLoop";
import { notifier, sendCleanupNotification } from "./notifications";
import { usedPercentFromDf } from "./notifier";
import { getPrefs } from "./prefs";
import { cleanSpace, scanSpace } from "./space";
import { weeklyCleanup } from "./weeklyCleanup";
import { runLocal, runSsh } from "./ssh";

const FIRST_CHECK_MS = 45 * 1000;
const CHECK_MS = 5 * 60 * 1000;
let firstTimer: ReturnType<typeof setTimeout> | null = null;

async function checkOnce(): Promise<void> {
  if (process.platform === "darwin") {
    const mac = await runLocal("df", ["-kP", "/System/Volumes/Data"], { timeout: 15000 });
    const percent = usedPercentFromDf(mac.stdout);
    if (percent !== null) notifier.handleDisk("This Mac", percent);
  }
  const config = getForwardConfig();
  if (config.target === null) return;
  const remote = await runSsh(config.target, "df -kP / 2>/dev/null", { timeout: 20000 });
  const percent = usedPercentFromDf(remote.stdout);
  if (percent !== null) notifier.handleDisk(config.name ?? "The host", percent);
}

export const cleanupRoutines = createCleanupRoutines({
  file: routinesFile,
  now: Date.now,
  scan: (target) => scanSpace(target, true),
  clean: cleanSpace,
  computers: () => {
    const { target, name } = getForwardConfig();
    return [
      ...(process.platform === "darwin" ? [{ target: null, name: "this Mac" }] : []),
      ...(target ? [{ target, name: name ?? "your PC" }] : []),
    ];
  },
  notify: sendCleanupNotification,
});

let timer: ReturnType<typeof setInterval> | null = null;

export function startDiskWatch(): void {
  if (timer !== null) return;
  const tick = () => {
    // Routines keep their settings and wait until Cleanup is back.
    if (!getPrefs().features.cleanup) return;
    void checkOnce().catch(() => undefined);
    void weeklyCleanup.tick().catch(() => undefined);
    void cleanupRoutines.tick().catch(() => undefined);
  };
  firstTimer = setTimeout(tick, FIRST_CHECK_MS);
  timer = setInterval(tick, CHECK_MS);
}

export function stopDiskWatch(): void {
  if (firstTimer !== null) clearTimeout(firstTimer);
  firstTimer = null;
  if (timer !== null) clearInterval(timer);
  timer = null;
}
