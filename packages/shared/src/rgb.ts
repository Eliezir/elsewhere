export const RGB_PICK_TARGETS = ["executable", "off", "restore"] as const;
export type RgbPickTarget = typeof RGB_PICK_TARGETS[number];
export const RGB_ACTIONS = ["off", "restore"] as const;
export type RgbAction = typeof RGB_ACTIONS[number];

export interface RgbStatus {
  supported: boolean;
  configured: Record<RgbPickTarget, boolean>;
  lastRequest: RgbAction | null;
}

export type RgbResult =
  | { status: "updated" | "cancelled" | "requested"; state: RgbStatus }
  | { status: "unsupported" | "busy" | "invalid-selection" | "not-configured" | "command-failed"; state: RgbStatus };

export const RGB_RELAY_PORT = 43771;
export type RgbPresence = "unknown" | "connected" | "disconnected";
export type RgbRemoteOperation = "connect" | "heartbeat" | "disconnect" | RgbAction;
export type RgbRemoteClientRequest =
  | { type: "connect"; host: string; code: string }
  | { type: "disconnect" | "reconnect" | RgbAction };
export type RgbRelayRequest = "start" | "stop" | "auto-on" | "auto-off" | "release";
export interface RgbRelayStatus {
  running: boolean;
  code: string | null;
  presence: RgbPresence;
  automation: boolean;
  manualOverride: boolean;
  reason: string;
}
export interface RgbRemoteClientStatus {
  connection: "disconnected" | "connected" | "unverified";
  canReconnect: boolean;
  reason: string;
}
