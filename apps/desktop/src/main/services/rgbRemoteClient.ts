import type { RgbAction, RgbRemoteClientStatus } from "@vmc/shared/rgb";
import { requestRgb } from "./rgbRelay";

type Pair = { origin: URL; code: string };
type Connection = Pair & { session: string };
const HEARTBEAT_MS = 15_000;

export function createRgbRemoteClient(post = requestRgb) {
  let epoch = 0;
  let pair: Pair | null = null;
  let active: Connection | null = null;
  let opening: Promise<boolean> | null = null;
  let closing: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pulseRunning = false;
  let actionRunning = false;
  let state: Omit<RgbRemoteClientStatus, "canReconnect"> = {
    connection: "disconnected", reason: "Pair with the Windows PC to send lighting requests.",
  };

  const status = (): RgbRemoteClientStatus => ({ ...state, canReconnect: pair !== null });
  async function safePost(...args: Parameters<typeof requestRgb>) {
    try {
      return await post(...args);
    } catch {
      return { code: 409 as const };
    }
  }
  const endSession = (current: Connection) => safePost(current.origin, current.code, "disconnect", current.session).then((r) => r.code === 200);

  function stopPulse(): void {
    clearInterval(timer);
    timer = undefined;
  }
  async function heartbeat(): Promise<void> {
    const current = active;
    if (!current || opening || closing || pulseRunning || actionRunning) return;
    pulseRunning = true;
    const at = epoch;
    try {
      const reply = await safePost(current.origin, current.code, "heartbeat", current.session);
      if (active !== current || epoch !== at) return;
      if (reply.code !== 200) {
        state = { connection: "unverified", reason: "Windows has not confirmed the connection. Reconnect if this continues." };
      } else if (state.connection !== "connected") {
        state = { connection: "connected", reason: "Secure Windows connection confirmed." };
      }
    } finally {
      pulseRunning = false;
    }
  }

  async function connect(next: Pair): Promise<RgbRemoteClientStatus> {
    if (opening || closing || actionRunning) return status();
    const at = ++epoch;
    stopPulse();
    const previous = active;
    state = { connection: "unverified", reason: "Waiting for Windows to confirm pairing." };
    opening = (async () => {
      // Refreshing the same pairing must not prove a disconnect on Windows.
      if (previous && previous.origin.origin !== next.origin.origin) {
        active = null;
        await endSession(previous);
        if (epoch !== at) return false;
      }
      const reply = await safePost(next.origin, next.code, "connect");
      if (reply.code !== 200 || !reply.session) {
        if (epoch === at) state = { connection: "unverified", reason: "Pairing did not succeed. Verify private Tailscale Serve and the Windows code." };
        return false;
      }
      const session = { ...next, session: reply.session };
      // A suspend, quit or explicit disconnect may arrive before the HTTPS response.
      if (epoch !== at) return endSession(session);
      pair = next;
      active = session;
      state = { connection: "connected", reason: "Secure Windows connection confirmed." };
      timer = setInterval(() => void heartbeat(), HEARTBEAT_MS);
      return true;
    })();
    try {
      await opening;
      return status();
    } finally {
      opening = null;
    }
  }

  function disconnect(): Promise<void> {
    if (closing) return closing;
    const current = active;
    const connectInFlight = opening;
    ++epoch;
    stopPulse();
    pair = null;
    active = null;
    state = { connection: "disconnected", reason: "Disconnected on this Mac." };
    const receipts = [
      ...(current ? [endSession(current)] : []),
      ...(connectInFlight ? [connectInFlight] : []),
    ];
    if (!receipts.length) return Promise.resolve();
    closing = Promise.all(receipts).then((results) => {
      state = { connection: "disconnected", reason: results.every(Boolean)
        ? "Windows confirmed the disconnect."
        : "Disconnected on this Mac; Windows did not confirm the disconnect." };
    }).finally(() => { closing = null; });
    return closing;
  }

  async function action(action: RgbAction): Promise<RgbRemoteClientStatus> {
    const current = active;
    if (!current || opening || closing || actionRunning || state.connection !== "connected") return status();
    actionRunning = true;
    try {
      const reply = await safePost(current.origin, current.code, action, current.session);
      if (active === current) state = { ...state, reason: reply.code === 200
        ? "OpenRGB finished the request. Check the lights to confirm."
        : "Windows held the request. Verify Work Mode, pairing and the saved profiles." };
      return status();
    } finally {
      actionRunning = false;
    }
  }

  return {
    status, connect, disconnect, action,
    hasLiveOrPendingSession: () => Boolean(active || opening || closing),
    reconnect: async () => pair ? connect(pair) : status(),
  };
}

/** Quit cannot depend on network availability. A bounded wait gives authenticated close
 * a chance without holding the app open if a peer is sleeping or unreachable. */
export function finishRgbBeforeQuit(client: Pick<ReturnType<typeof createRgbRemoteClient>, "hasLiveOrPendingSession" | "disconnect">, timeoutMs = 2_000): Promise<void> | null {
  if (!client.hasLiveOrPendingSession()) return null;
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    void client.disconnect().catch(() => undefined).finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
