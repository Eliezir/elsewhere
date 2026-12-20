import type { WakeCheckResult } from "@vmc/shared";

export const WAKE_RECONNECT_TIMEOUT_MS = 60_000;
const WAKE_RETRY_DELAY_MS = 4_000;

type WakeReconnectResult = WakeCheckResult | { status: "cancelled" };

/** Explicit, bounded watch of the caller's selected host. This never sends a wake command. */
export function waitForWakeConnection(check: () => Promise<WakeCheckResult>, signal: AbortSignal): Promise<WakeReconnectResult> {
  return new Promise((resolve) => {
    let done = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    function finish(result: WakeReconnectResult): void {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      clearTimeout(retry);
      signal.removeEventListener("abort", cancel);
      resolve(result);
    }

    const cancel = () => finish({ status: "cancelled" });

    async function probe(): Promise<void> {
      if (done) return;
      try {
        const result = await check();
        if (done) return;
        if (result.status === "unconfirmed" && result.retryable === true) {
          retry = setTimeout(() => void probe(), WAKE_RETRY_DELAY_MS);
        } else {
          finish(result);
        }
      } catch {
        finish({ status: "unconfirmed", message: "Couldn't check SSH. The PC's wake state is unknown." });
      }
    }

    if (signal.aborted) {
      resolve({ status: "cancelled" });
      return;
    }
    const deadline = setTimeout(() => finish({
      status: "unconfirmed",
      message: "SSH didn't respond within 1 minute. The PC's wake state is unknown. Check again when it's ready.",
    }), WAKE_RECONNECT_TIMEOUT_MS);
    signal.addEventListener("abort", cancel, { once: true });
    void probe();
  });
}
