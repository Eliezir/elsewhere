import type { RgbAction, RgbRemoteClientStatus } from "@vmc/shared/rgb";
import { requestRgb } from "./rgbRelay";

type Pair = { origin: URL; code: string };
type Connection = Pair & { session: string };
const HEARTBEAT_MS = 15_000;

export function createRgbRemoteClient(post = requestRgb) {
  let epoch = 0;
  let abandonedBeforeEpoch = 0;
  let pair: Pair | null = null;
  let active: Connection | null = null;
  let opening: Promise<boolean> | null = null;
  let openingAt = 0;
  let closing: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pulseRunning = false;
  let actionAt: number | null = null;
  let last: RgbAction | null = null;
  let state: Omit<RgbRemoteClientStatus, "canReconnect" | "last"> = {
    connection: "disconnected", reason: "Pair with the Windows PC to send lighting requests.",
  };

  const status = (): RgbRemoteClientStatus => ({ ...state, canReconnect: pair !== null, last });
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
    if (!current || opening || closing || pulseRunning || actionAt !== null) return;
    pulseRunning = true;
    const at = epoch;
    try {
      const reply = await safePost(current.origin, current.code, "heartbeat", current.session);
      if (active !== current || epoch !== at) return;
      if (reply.code !== 200) {
        state = { connection: "unverified", reason: "Windows has not confirmed the connection. Reconnect if this continues." };
        return;
      }
      if (reply.last !== undefined) last = reply.last;
      if (state.connection !== "connected") state = { connection: "connected", reason: "Secure Windows connection confirmed." };
    } finally {
      pulseRunning = false;
    }
  }

  // Work started before a profile change belongs to the old PC and must not block the new one.
  const sameProfile = (at: number) => at >= abandonedBeforeEpoch;

  async function connect(next: Pair): Promise<RgbRemoteClientStatus> {
    if ((opening && sameProfile(openingAt)) || closing || (actionAt !== null && sameProfile(actionAt))) return status();
    const at = ++epoch;
    stopPulse();
    const previous = active;
    state = { connection: "unverified", reason: "Waiting for Windows to confirm pairing." };
    openingAt = at;
    const mine = (async () => {
      // Changing the address is not evidence that the Mac left the previous PC.
      if (previous && previous.origin.href !== next.origin.href) active = null;
      const reply = await safePost(next.origin, next.code, "connect");
      if (reply.code === 403 && epoch === at && pair?.code === next.code) {
        // Windows answered and no longer accepts this code: the saved pairing is over.
        pair = null;
        active = null;
        state = { connection: "disconnected", reason: "Windows no longer accepts this pairing. Allow pairing there and enter the new code." };
        return false;
      }
      if (reply.code !== 200 || !reply.session) {
        if (epoch === at) state = { connection: "unverified", reason: next.origin.protocol === "ssh:"
          ? "Pairing did not succeed. Check that Elsewhere on Windows allows pairing and that the code matches."
          : "Pairing did not succeed. Verify private Tailscale Serve and the Windows code." };
        return false;
      }
      const session = { ...next, session: reply.session };
      // Close outstanding handshakes only for a real explicit close, not a profile change.
      // A stale reply must not create evidence of absence on the old PC.
      if (epoch !== at) return at < abandonedBeforeEpoch ? false : endSession(session);
      pair = next;
      active = session;
      if (reply.last !== undefined) last = reply.last;
      state = { connection: "connected", reason: "Secure Windows connection confirmed." };
      timer = setInterval(() => void heartbeat(), HEARTBEAT_MS);
      return true;
    })();
    opening = mine;
    try {
      await mine;
      return status();
    } finally {
      if (opening === mine) opening = null;
    }
  }

  function forgetForProfileChange(): void {
    abandonedBeforeEpoch = ++epoch;
    stopPulse();
    pair = null;
    active = null;
    last = null;
    state = { connection: "disconnected", reason: "Pair lighting separately for the selected Windows PC." };
  }

  /** Takes up a pairing saved earlier. Nothing is sent until the user asks for something. */
  function resume(saved: Pair): void {
    if (active || opening && sameProfile(openingAt) || closing) return;
    pair = saved;
    state = { connection: "disconnected", reason: "Paired. Connects when you use the lights." };
  }

  /** Ends the session. The pairing is forgotten too unless `keepPairing` is set. */
  function disconnect({ keepPairing = false } = {}): Promise<void> {
    if (closing) {
      if (!keepPairing) pair = null;
      return closing;
    }
    const current = active;
    const connectInFlight = opening && sameProfile(openingAt) ? opening : null;
    const at = ++epoch;
    stopPulse();
    if (!keepPairing) pair = null;
    active = null;
    state = { connection: "disconnected", reason: "Disconnected on this Mac." };
    const receipts = [
      ...(current ? [endSession(current)] : []),
      ...(connectInFlight ? [connectInFlight] : []),
    ];
    if (!receipts.length) return Promise.resolve();
    closing = Promise.all(receipts).then((results) => {
      if (at === epoch) state = { connection: "disconnected", reason: results.every(Boolean)
        ? "Windows confirmed the disconnect."
        : "Disconnected on this Mac; Windows did not confirm the disconnect." };
    }).finally(() => { closing = null; });
    return closing;
  }

  async function action(action: RgbAction): Promise<RgbRemoteClientStatus> {
    const live = active;
    if (!live || opening || closing || actionAt !== null || state.connection !== "connected") return status();
    const at = epoch;
    actionAt = at;
    try {
      const reply = await safePost(live.origin, live.code, action, live.session);
      if (active !== live) return status();
      // An older PC doesn't say how the lights are, so its yes is the answer.
      if (reply.last !== undefined) last = reply.last;
      else if (reply.code === 200) last = action;
      state = { ...state, reason: reply.code === 200
        ? "OpenRGB finished the request. Check the lights to confirm."
        : "Windows held the request. Verify Work Mode, pairing and the saved profiles." };
      return status();
    } finally {
      if (actionAt === at) actionAt = null;
    }
  }

  /** A light request that first reopens the session of an existing pairing when there is none. */
  async function request(wanted: RgbAction): Promise<RgbRemoteClientStatus> {
    if (closing) await closing;
    if (pair && !opening && actionAt === null && (!active || state.connection !== "connected")) {
      const opened = await connect(pair);
      if (opened.connection !== "connected") return opened;
    }
    return action(wanted);
  }

  return {
    status, connect, disconnect, action, request, resume, forgetForProfileChange,
    pairing: () => pair,
    hasLiveOrPendingSession: () => Boolean(active || opening || closing),
    reconnect: async () => pair ? connect(pair) : status(),
  };
}

const PROFILE_MISMATCH: RgbRemoteClientStatus = {
  connection: "unverified", canReconnect: false, last: null, reason: "Select and configure this Windows PC before pairing its lighting.",
};

export function scopeRgbRemoteClient(
  client: Pick<ReturnType<typeof createRgbRemoteClient>, "status" | "forgetForProfileChange">,
  selectedProfile: () => string | null,
  onSelect: (profile: string) => void = () => undefined,
) {
  let last = selectedProfile();
  if (last !== null) onSelect(last);
  let revision = 0;
  function syncSelection(): string | null {
    const current = selectedProfile();
    if (last !== current) {
      last = current;
      revision++;
      client.forgetForProfileChange();
      if (current !== null) onSelect(current);
    }
    return last;
  }
  function status(expected: unknown): RgbRemoteClientStatus {
    const current = syncSelection();
    return current !== null && expected === current ? client.status() : PROFILE_MISMATCH;
  }
  async function run(expected: unknown, operation: () => Promise<RgbRemoteClientStatus>): Promise<RgbRemoteClientStatus> {
    const current = syncSelection();
    if (current === null || expected !== current) return PROFILE_MISMATCH;
    const at = revision;
    const result = await operation();
    return syncSelection() === current && at === revision ? result : PROFILE_MISMATCH;
  }
  return { syncSelection, status, run };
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
