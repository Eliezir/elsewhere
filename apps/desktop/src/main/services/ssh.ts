import { spawn } from "node:child_process";
import type { VmTarget } from "@vmc/shared";
import { extractApprovalUrl } from "./urls";

export interface SshResult {
  code: number | null;
  stdout: string;
  stderr: string;
  approvalUrl?: string | null;
}

export function shq(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function sshBaseArgs(target: VmTarget): string[] {
  return ["-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "-o", "ServerAliveInterval=10", `${target.user}@${target.host}`];
}

export function runLocal(command: string, args: readonly string[], options: { input?: Buffer | string; timeout?: number; cwd?: string; stopOnApproval?: boolean; maxOutputBytes?: number; /** The timeout also ends what the command started. */ group?: boolean } = {}): Promise<SshResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: options.cwd, stdio: ["pipe", "pipe", "pipe"], detached: options.group });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const timer = options.timeout ? setTimeout(() => {
      try {
        if (options.group && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch { /* It ended by itself. */ }
    }, options.timeout) : null;
    const limit = options.maxOutputBytes;
    let totalBytes = 0;
    let exceededOutput = false;
    const save = (buffers: Buffer[], chunk: Buffer): boolean => {
      if (exceededOutput) return false;
      if (limit !== undefined) {
        totalBytes += chunk.length;
        if (totalBytes > limit) {
          exceededOutput = true;
          out.length = 0;
          err.length = 0;
          child.kill("SIGKILL");
          return false;
        }
      }
      buffers.push(chunk);
      return true;
    };
    child.stdout.on("data", (chunk: Buffer) => save(out, chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      if (save(err, chunk) && options.stopOnApproval && extractApprovalUrl(Buffer.concat(err).toString("utf8"))) child.kill("SIGTERM");
    });
    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      resolve({ code: null, stdout: "", stderr: error.message });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (exceededOutput) {
        resolve({ code: null, stdout: "", stderr: "Process output exceeded the limit.", approvalUrl: null });
        return;
      }
      const stderr = Buffer.concat(err).toString("utf8");
      resolve({ code, stdout: Buffer.concat(out).toString("utf8"), stderr, approvalUrl: extractApprovalUrl(stderr) });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(options.input);
  });
}

export function runSsh(target: VmTarget, script: string, options: { timeout?: number; maxOutputBytes?: number; strictHostKey?: boolean } = {}): Promise<SshResult> {
  const identity = options.strictHostKey ? ["-o", "StrictHostKeyChecking=yes", "-o", "ControlPath=none", "-o", "UpdateHostKeys=no"] : [];
  return runLocal("ssh", [...identity, ...sshBaseArgs(target), "sh", "-s"], { input: script, timeout: options.timeout ?? 30000, maxOutputBytes: options.maxOutputBytes, stopOnApproval: true });
}

export function describeSshFailure(result: SshResult): string {
  if (result.approvalUrl) return "Tailscale SSH needs your approval before it lets this Mac in.";
  const text = result.stderr.trim().split("\n").pop() ?? "";
  if (/timed out|No route|Network is unreachable|Could not resolve/i.test(text)) return "Can't reach the VM. Is Tailscale connected?";
  if (/Permission denied|publickey/i.test(text)) return "The VM refused the SSH login. Check the user name in Settings.";
  if (result.code === null && text !== "") return text;
  return text === "" ? "The VM command failed." : text;
}
