import type { IdleSleepPreview, VmTarget } from "@vmc/shared";
import { BUSY_SCRIPT, parseBusy } from "./pcMode";
import { describeSshFailure, runSsh, type SshResult } from "./ssh";

export function interpretIdleSleepPreview(result: SshResult): IdleSleepPreview {
  if (result.code !== 0) {
    return { decision: "unknown", reasons: [describeSshFailure(result)] };
  }
  const reasons = [...new Set(parseBusy(result.stdout))];
  if (reasons.length > 0) return { decision: "stay-awake", reasons };
  if (!/^@@DONE\r?$/m.test(result.stdout)) {
    return { decision: "unknown", reasons: ["The host did not return a complete activity check."] };
  }
  return {
    decision: "unknown",
    reasons: [
      "No activity was detected by the WSL checks in this snapshot.",
      "Windows input, games, remote sessions and the total idle duration are not verified.",
    ],
  };
}

export async function getIdleSleepPreview(target: VmTarget, probe = runSsh): Promise<IdleSleepPreview> {
  return interpretIdleSleepPreview(await probe(target, BUSY_SCRIPT, { timeout: 20000 }));
}
