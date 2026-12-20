import { randomUUID } from "node:crypto";
import type { VmTarget, WakeCheckResult } from "@vmc/shared";
import { runLocal, sshBaseArgs } from "./ssh";
import { extractApprovalUrl } from "./urls";

const MAX_SSH_OUTPUT = 16 * 1024;
const UNCONFIRMED = "SSH isn't reachable yet. This doesn't tell us whether the PC woke up.";
const CHANGED_HOST = "The selected host changed. Check SSH again for the current host.";

function isSelected(requested: VmTarget, selected: VmTarget | null): boolean {
  return selected !== null && requested.host === selected.host && requested.user === selected.user;
}

/** A one-shot SSH check, not a cached tray status, a forwarded port, or a wake action. */
export async function checkWakeConnection(
  target: VmTarget,
  currentTarget: () => VmTarget | null,
  run = runLocal,
): Promise<WakeCheckResult> {
  if (!isSelected(target, currentTarget())) return { status: "unconfirmed", message: CHANGED_HOST };

  const marker = `ELSEWHERE_SSH_READY_${randomUUID()}`;
  const result = await run("ssh", [
    ...sshBaseArgs(target).slice(0, -1),
    "-o", "StrictHostKeyChecking=yes",
    "-o", "UpdateHostKeys=no",
    "-o", "ControlPath=none", // Never reuse an established multiplexed connection.
    "-o", "ClearAllForwardings=yes",
    "-o", "ForwardAgent=no",
    "-o", "PermitLocalCommand=no",
    "-T", "-n", "-x", "--", `${target.user}@${target.host}`, `echo ${marker}`,
  ], { timeout: 12_000, stopOnApproval: true, maxOutputBytes: MAX_SSH_OUTPUT }).catch(() => null);

  if (!isSelected(target, currentTarget())) return { status: "unconfirmed", message: CHANGED_HOST };
  if (result === null) return { status: "unconfirmed", message: UNCONFIRMED };
  const approvalUrl = extractApprovalUrl(result.stderr);
  if (approvalUrl !== null) return { status: "approval", url: approvalUrl };
  if (result.code === 0 && result.stdout.split(/\r?\n/).includes(marker)) return { status: "confirmed" };
  if (/host key verification failed|remote host identification has changed/i.test(result.stderr)) {
    return { status: "unconfirmed", message: "SSH couldn't verify this host's identity. Verify the host key before trying again." };
  }
  if (/permission denied|authentication failed/i.test(result.stderr)) {
    return { status: "unconfirmed", message: "SSH refused this login. Check the host's SSH user and access before trying again." };
  }
  // Only a missing/failed transport can plausibly become ready during boot.
  // Never poll a wrong response, oversized output, or a missing local binary.
  const retryable = result.code === 255 || (result.code === null && result.stderr.trim() === "");
  return { status: "unconfirmed", message: UNCONFIRMED, ...(retryable ? { retryable: true as const } : {}) };
}
