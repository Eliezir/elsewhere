import { execFile } from "node:child_process";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { powerMonitor } from "electron";
import { inspectWorkModeHost, type WorkModeHostReport } from "./workModeHostDiagnostic";

async function readBoundedRecord(path: string): Promise<string | null> {
  try {
    const handle = await open(path, "r");
    try {
      const buffer = Buffer.alloc(1025);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      return buffer.toString("utf8", 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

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
    readModeRecord: () => readBoundedRecord(join(userData, "work-mode-v1.json")),
    readWindowsIdleState: (threshold) => powerMonitor.getSystemIdleState(threshold),
    listRunningWsl,
  });
}
