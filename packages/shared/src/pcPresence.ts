export const PC_PRESENCE_PATH = "/v1/presence";
export const PC_PRESENCE_PORT = 47942;
export const PRESENCE_LEASE_MS = 3 * 60_000;
export type PcPresence = "home" | "away" | "unknown";

export type PcPresencePhoneReading =
  | { signal: "fresh"; presence: "home" | "away" }
  | { signal: "not-listening" | "paused" | "waiting" | "reported-unknown" | "stale"; presence: "unknown" };

export type PcPresenceStatus =
  | { status: "unsupported" | "off" }
  | {
    status: "ready";
    /** Enabled means the Windows listener is local; it does not verify reachability from Android. */
    phoneStatus: "enabled" | "disabled" | "unavailable";
    phoneSignal: PcPresencePhoneReading["signal"];
    presence: PcPresence;
    source: "manual" | "phone" | "none";
    /** Advisory only; cannot authorize sleep or establish that workload is idle. */
    suggestedIdleMinutes: 10 | 30 | null;
  };

export function isPcPresence(value: unknown): value is PcPresence {
  return value === "home" || value === "away" || value === "unknown";
}

export function previewPresenceIdleMinutes(value: PcPresence): 10 | 30 | null {
  return value === "home" ? 30 : value === "away" ? 10 : null;
}
