import { PhoneCancelSchema, PhoneLightsSchema, PhonePowerResultSchema, PhoneSpaceSchema, PhoneStatusSchema, type PhoneIdle, type PhoneLights, type PhonePair, type PhonePower, type PhonePowerResult, type PhoneSpace, type PhoneSpaceClean, type PhoneStatus } from "@vmc/shared/phone";

const TIMEOUT_MS = 12_000;

/** `away`: nothing answered. `unpaired`: the PC no longer accepts this phone. */
export class PcError extends Error {
  constructor(readonly kind: "away" | "unpaired" | "failed", message: string) {
    super(message);
  }
}

async function call(pair: PhonePair, path: string, init?: { method: "POST"; body?: string }, timeout = TIMEOUT_MS): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(`http://${pair.host}:${pair.port}${path}`, { ...init, headers: { authorization: `Bearer ${pair.token}` }, signal: abort.signal })
      .catch(() => { throw new PcError("away", "Your PC isn't answering."); });
    if (response.status === 401) throw new PcError("unpaired", "Your PC no longer accepts this phone. Pair it again.");
    if (response.status === 409) throw new PcError("failed", "The list changed on the PC. Here is the new one.");
    if (!response.ok) throw new PcError("failed", "The PC couldn't do that.");
    return await response.json().catch(() => { throw new PcError("failed", "The PC sent an answer this app doesn't understand."); });
  } finally {
    clearTimeout(timer);
  }
}

export async function getStatus(pair: PhonePair, timeout?: number): Promise<PhoneStatus> {
  const status = PhoneStatusSchema.safeParse(await call(pair, "/v1/status", undefined, timeout));
  if (!status.success) throw new PcError("failed", "This app and the PC have different versions. Update both.");
  return status.data;
}

export async function power(pair: PhonePair, input: PhonePower): Promise<PhonePowerResult> {
  return PhonePowerResultSchema.parse(await call(pair, "/v1/power", { method: "POST", body: JSON.stringify(input) }, 40_000));
}

/** Stops a shutdown or restart on its way. False when it was too late, or there was none. */
export async function cancelPower(pair: PhonePair): Promise<boolean> {
  return PhoneCancelSchema.parse(await call(pair, "/v1/power/cancel", { method: "POST" }, 15_000)).cancelled;
}

export async function stayOn(pair: PhonePair): Promise<void> {
  await call(pair, "/v1/stay-on", { method: "POST" }, 25_000);
}

/** Sleeps or shuts down once WSL has been idle for a while. Turning it off is `stayOn`. */
export async function whenIdle(pair: PhonePair, input: PhoneIdle): Promise<void> {
  await call(pair, "/v1/idle", { method: "POST", body: JSON.stringify(input) }, 25_000);
}

/** Without an action it only looks. */
export async function lights(pair: PhonePair, action?: "off" | "restore"): Promise<PhoneLights> {
  return PhoneLightsSchema.parse(await call(pair, "/v1/lights", action && { method: "POST", body: JSON.stringify({ action }) }, 20_000));
}

export async function space(pair: PhonePair, action?: "scan" | PhoneSpaceClean): Promise<PhoneSpace> {
  return PhoneSpaceSchema.parse(await (action === undefined ? call(pair, "/v1/space")
    : action === "scan" ? call(pair, "/v1/space/scan", { method: "POST" })
    : call(pair, "/v1/space/clean", { method: "POST", body: JSON.stringify(action) })));
}
