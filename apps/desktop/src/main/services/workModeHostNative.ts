import { execFile } from "node:child_process";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { powerMonitor } from "electron";
import { readBoundedModeRecord } from "./pcModeSelection";
import { inspectWorkModeHost, type WorkModeHostReport } from "./workModeHostDiagnostic";

function listRunningWsl(): Promise<string> {
  const executable = join(process.env.SystemRoot ?? "C:/Windows", "System32", "wsl.exe");
  return new Promise((resolve, reject) => {
    execFile(executable, ["--list", "--running", "--quiet"], { windowsHide: true, timeout: 4_000, maxBuffer: 8_192, encoding: "buffer" }, (error, output) => {
      if (error) reject(error);
      else resolve(output.includes(0) ? output.toString("utf16le") : output.toString("utf8"));
    });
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
