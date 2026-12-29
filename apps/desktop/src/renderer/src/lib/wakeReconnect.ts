import type { WakeCheckResult, WakeResult } from "@vmc/shared";

export const WAKE_RECONNECT_TIMEOUT_MS = 180_000;
const WAKE_RETRY_DELAY_MS = 4_000;

type WakeReconnectResult = WakeCheckResult | { status: "cancelled" };
type LocalWakeResult = WakeReconnectResult | { status: "send-failed"; message: string };

const SEND_FAILED = "Couldn't send the wake request.";

/** One press sends once, then uses only fresh read-only SSH checks. */
export async function wakeThenWaitForConnection(
  send: () => Promise<WakeResult>,
  check: () => Promise<WakeCheckResult>,
  signal: AbortSignal,
  onSent: (result: WakeResult) => void,
): Promise<LocalWakeResult> {
  if (signal.aborted) return { status: "cancelled" };
  let sent: WakeResult;
  try {
    sent = await send();
  } catch {
    return signal.aborted ? { status: "cancelled" } : { status: "send-failed", message: SEND_FAILED };
  }
  if (signal.aborted) return { status: "cancelled" };
  if (!sent.ok) return { status: "send-failed", message: sent.error ?? SEND_FAILED };
  onSent(sent);
  return waitForWakeConnection(check, signal);
}

/** A cold start takes far longer than a wake from sleep, so the wait covers both.
 * Explicit, bounded watch of the caller's selected host. This never sends a wake command. */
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
      message: "The PC didn't answer within 3 minutes. It may still be starting, so check again in a moment.",
    }), WAKE_RECONNECT_TIMEOUT_MS);
    signal.addEventListener("abort", cancel, { once: true });
    void probe();
  });
}
