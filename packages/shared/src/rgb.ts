export const RGB_ACTIONS = ["off", "restore"] as const;
export type RgbAction = typeof RGB_ACTIONS[number];

/** Whether OpenRGB's own server answered on this PC's loopback port. */
export type RgbServerState = "unknown" | "ready" | "unreachable" | "unsupported";

export interface RgbStatus {
  supported: boolean;
  server: RgbServerState;
  /** Profile names saved in OpenRGB, from the last check. */
  profiles: string[];
  selected: Record<RgbAction, string | null>;
  /** Both profiles are chosen. */
  configured: boolean;
  lastRequest: RgbAction | null;
}

export type RgbResult =
  | { status: "updated" | "cancelled" | "requested"; state: RgbStatus }
  | { status: "unsupported" | "busy" | "invalid-selection" | "not-configured" | "server-unavailable"; state: RgbStatus };

/** What Windows tells the phone server in WSL about the lights. */
export interface RgbPhoneLights {
  /** Both profiles are chosen. */
  setUp: boolean;
  /** Windows is in Work mode. */
  work: boolean;
  last: RgbAction | null;
}

/** The last request the PC took, or null when it hasn't had one since Elsewhere started or doesn't say. */
export function rgbLast(value: unknown): RgbAction | null {
  return RGB_ACTIONS.find((action) => action === value) ?? null;
}

export const RGB_RELAY_PORT = 43771;
export type RgbPresence = "unknown" | "connected" | "disconnected";
export type RgbRemoteOperation = "connect" | "heartbeat" | "disconnect" | RgbAction;
export type RgbRemoteClientRequest =
  | { type: "connect"; host: string; code: string }
  /** Pair through the selected PC's existing SSH connection, with no Tailscale on Windows. */
  | { type: "connect-ssh"; code: string }
  /** `disconnect` ends the session and keeps the pairing; `forget` drops both. */
  | { type: "disconnect" | "forget" | "reconnect" | RgbAction };
/** A routing scope, not authentication. Windows pairing still requires the relay code. */
export function rgbPcProfileKey(id: string, host: string, user: string): string {
  return JSON.stringify([id, host.trim(), user.trim()]);
}
export type RgbRelayRequest = "start" | "stop";
export interface RgbRelayStatus {
  running: boolean;
  code: string | null;
  presence: RgbPresence;
  reason: string;
}

/** Whether the owner's Mac answers on the home network, by its Bonjour (.local) name. */
export type MacHomePresence = "home" | "away" | "unknown";
export type RgbAwayRequest = { type: "enable" | "disable" | "release" } | { type: "set-mac"; name: string };
export interface RgbAwayStatus {
  supported: boolean;
  enabled: boolean;
  /** The Mac's local hostname without ".local", or "" when not set. */
  macName: string;
  home: MacHomePresence;
  /** Whole minutes since the Mac last answered, or null if it has not answered since Elsewhere started. */
  lastSeenMinutes: number | null;
  manualOverride: boolean;
  reason: string;
}
const MAC_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
/** Accepts "Name" or "Name.local"; returns the bare local hostname, or null if it is not one. */
export function normalizeMacName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\.local\.?$/i, "");
  return MAC_NAME.test(name) ? name : null;
}
export interface RgbRemoteClientStatus {
  connection: "disconnected" | "connected" | "unverified";
  canReconnect: boolean;
  reason: string;
  /** The last lights request this Mac knows of. The PC sends it with every answer, so it also covers the phone and the PC itself. */
  last: RgbAction | null;
}
