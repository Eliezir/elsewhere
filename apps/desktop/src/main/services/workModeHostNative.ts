import { execFile } from "node:child_process";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { powerMonitor } from "electron";
import { createWorkModeHostWatch } from "./workModeHostWatch";
import { createWorkModeReadinessCheck } from "./workModeReadiness";
import { createPcModeSelectionStore, readBoundedModeRecord } from "./pcModeSelection";
import { inspectWorkModeHost, type WorkModeHostReport } from "./workModeHostDiagnostic";

function listRunningWsl(): Promise<string> {
  const executable = join(process.env.SystemRoot ?? "C:/Windows", "System32", "wsl.exe");
  return new Promise((resolve, reject) => {
    execFile(executable, ["--list", "--running", "--quiet"], { windowsHide: true, timeout: 4_000, maxBuffer: 8_192, encoding: "buffer" }, (error, output, stderr) => {
      if (error || stderr.length) reject(error ?? new Error("WSL inventory unavailable"));
      else resolve(output.includes(0) ? output.toString("utf16le") : output.toString("utf8"));
    });
  });
}

function readWindowsPowerRequests(): Promise<string> {
  const executable = join(process.env.SystemRoot ?? "C:/Windows", "System32", "powercfg.exe");
  return new Promise((resolve, reject) => {
    // /requests reads the native power manager without changing a plan or raising privileges.
    execFile(executable, ["/requests"], { windowsHide: true, timeout: 4_000, maxBuffer: 16_384, encoding: "buffer" }, (error, output, stderr) => {
      if (error || stderr.length) reject(error ?? new Error("Power request diagnostic unavailable"));
      else resolve(output.includes(0) ? output.toString("utf16le") : output.toString("utf8"));
    });
  });
}

export function nativeWorkModeReadiness(userData: string) {
  const mode = createPcModeSelectionStore(process.platform, userData);
  return createWorkModeReadinessCheck({
    platform: process.platform,
    nowMs: () => Math.floor(performance.now()),
    readModeSelection: mode.get,
    readWindowsIdleState: (seconds) => powerMonitor.getSystemIdleState(seconds),
    listRunningWsl,
    readWindowsPowerRequests,
  });
}

export function getNativeWorkModeDiagnostic(userData: string): Promise<WorkModeHostReport> {
  return inspectWorkModeHost({
    platform: process.platform,
    nowMs: () => Math.floor(performance.now()),
    readModeRecord: () => readBoundedModeRecord(userData),
    readWindowsIdleState: (threshold) => powerMonitor.getSystemIdleState(threshold),
    listRunningWsl,
  });
}


/** Opt-in foreground loop. Never used by normal desktop startup. */
export function runNativeWorkModeWatch(userData: string, write: (line: string) => void, exit: () => void): void {
  if (process.platform !== "win32") {
    write(JSON.stringify({ status: "unsupported" }));
    exit();
    return;
  }
  const store = createPcModeSelectionStore(process.platform, userData);
  const watcher = createWorkModeHostWatch({
    nowMs: () => Math.floor(performance.now()),
    readModeSelection: store.get,
    readWindowsIdleState: (threshold) => powerMonitor.getSystemIdleState(threshold),
    listRunningWsl,
    readWindowsPowerRequests,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let suspended = false;
  let previous = "";
  let generation = 0;

  async function tick(): Promise<void> {
    const tickGeneration = generation;
    if (stopped || suspended) return;
    const sample = await watcher.sample();
    if (stopped || suspended || generation !== tickGeneration) return;
    if (sample !== null) {
      const line = JSON.stringify(sample);
      if (line !== previous) {
        previous = line;
        write(line);
      }
    }
    timer = setTimeout(() => void tick(), 5_000);
  }

  const suspend = () => {
    suspended = true;
    generation++;
    clearTimeout(timer);
    watcher.reset();
    previous = "";
    write(JSON.stringify({ status: "dry-run", decision: "hold", reason: "suspended" }));
  };
  const resume = () => {
    suspended = false;
    generation++;
    clearTimeout(timer);
    watcher.reset();
    previous = "";
    void tick();
  };
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    watcher.stop();
    powerMonitor.removeListener("suspend", suspend);
    powerMonitor.removeListener("resume", resume);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    exit();
  };

  powerMonitor.on("suspend", suspend);
  powerMonitor.on("resume", resume);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  void tick();
}
