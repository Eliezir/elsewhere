import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { PC_PRESENCE_PORT, isPcPresence, previewPresenceIdleMinutes, type PcPresence, type PcPresenceStatus } from "@vmc/shared";
import { createPcPresenceReceiver } from "./pcPresenceReceiver";

const MANUAL_TTL_MS = 4 * 60 * 60_000;

export function createPcPresenceService(
  platform: string,
  port = PC_PRESENCE_PORT,
  clock = { wall: Date.now, monotonic: () => performance.now() },
) {
  const supported = platform === "win32";
  let receiver: ReturnType<typeof createPcPresenceReceiver> | null = null;
  let token: string | null = null;
  let manual: { state: PcPresence; startedAtMs: number; untilWall: number; untilMono: number } | null = null;
  let unavailable = false;
  let terminated = false;
  let paused = false;
  let generation = 0;
  let pairingEpoch = 0;
  let queue: Promise<unknown> = Promise.resolve();

  function serialize<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  }

  function status(): PcPresenceStatus {
    if (!supported) return { status: "unsupported" };
    if (terminated) return { status: "off" };
    const now = clock.wall();
    if (manual !== null && (now < manual.startedAtMs || now >= manual.untilWall || clock.monotonic() >= manual.untilMono)) manual = null;
    const phone = receiver?.readStatus() ?? { signal: "not-listening", presence: "unknown" } as const;
    const state = paused ? "unknown" : manual?.state ?? phone.presence;
    const source = paused ? "none" : manual !== null ? "manual" : phone.presence === "unknown" ? "none" : "phone";
    const receiverUnavailable = unavailable || (receiver !== null && phone.signal === "not-listening");
    return {
      status: "ready",
      phoneStatus: receiverUnavailable ? "unavailable" : receiver !== null ? "enabled" : "disabled",
      phoneSignal: phone.signal, presence: state, source, suggestedIdleMinutes: previewPresenceIdleMinutes(state),
    };
  }

  function enable(): Promise<PcPresenceStatus> {
    const enablingInGeneration = generation;
    return serialize(async () => {
      if (!supported || terminated || receiver !== null || enablingInGeneration !== generation) return status();
      const secret = randomBytes(32).toString("hex");
      const candidate = createPcPresenceReceiver(secret, clock);
      try {
        // New listener, new key for every explicit opt-in. No settings or token file.
        await candidate.start(port);
        if (terminated || enablingInGeneration !== generation) {
          await candidate.close();
          return status();
        }
        candidate.reset(paused);
        receiver = candidate;
        token = secret;
        unavailable = false;
      } catch {
        await candidate.close();
        unavailable = true;
      }
      return status();
    });
  }

  function disable(): Promise<PcPresenceStatus> {
    generation++;
    pairingEpoch++;
    unavailable = false;
    token = null;
    const current = receiver;
    receiver = null;
    const closing = current?.close(); // Revokes admission synchronously; wait before rebinding.
    return serialize(async () => {
      await closing;
      return status();
    });
  }

  function setManual(state: unknown): PcPresenceStatus {
    if (!supported || terminated || paused) return status();
    if (state === null) manual = null;
    else if (isPcPresence(state)) {
      const startedAtMs = clock.wall();
      manual = { state, startedAtMs, untilWall: startedAtMs + MANUAL_TTL_MS, untilMono: clock.monotonic() + MANUAL_TTL_MS };
    }
    return status();
  }

  function preparePairingKeyCopy(): ((copy: (secret: string) => void) => boolean) | null {
    if (terminated || paused || token === null || receiver === null || receiver.readStatus().signal === "not-listening") return null;
    const epoch = pairingEpoch;
    let used = false;
    return (copy) => {
      if (used) return false;
      used = true;
      if (epoch !== pairingEpoch || terminated || paused || token === null || receiver === null ||
        receiver.readStatus().signal === "not-listening") return false;
      copy(token);
      return true;
    };
  }

  function copyPairingKey(copy: (secret: string) => void): boolean {
    return preparePairingKeyCopy()?.(copy) ?? false;
  }

  function reset(pause: boolean): void {
    pairingEpoch++;
    paused = pause;
    manual = null;
    receiver?.reset(pause);
  }

  async function stop(): Promise<void> {
    terminated = true;
    reset(true);
    await disable();
  }

  return { status, enable, disable, setManual, copyPairingKey, preparePairingKeyCopy, reset, stop };
}
