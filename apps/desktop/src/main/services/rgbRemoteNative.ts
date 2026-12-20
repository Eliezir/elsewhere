import { app, BrowserWindow, dialog, ipcMain, powerMonitor } from "electron";
import { IPC } from "@vmc/shared";
import { RGB_ACTIONS, type RgbRemoteClientRequest, type RgbRemoteClientStatus, type RgbRelayStatus } from "@vmc/shared/rgb";
import { isTrustedAppMainFrame } from "../trustedAppFrame";
import type { createNativeOpenRgbControl } from "./openRgb";
import type { createPcModeSelectionStore } from "./pcModeSelection";
import { createRgbAutomation, type RgbObservation } from "./rgbAutomation";
import { createRgbRelay, requestRgb, rgbOrigin } from "./rgbRelay";

const REASONS = {
  disabled: "Automatic lighting is off.",
  "manual-override": "A manual lighting request is holding the current setting.",
  "not-work-mode": "Windows is not in confirmed Work Mode.",
  "mac-connected": "The paired Mac session is connected.",
  "connection-unknown": "An authenticated Mac disconnect has not been confirmed.",
  "input-unverified": "Windows interactive input could not be verified.",
  "waiting-for-idle": "Waiting for ten minutes without local Windows input.",
  "already-requested": "OpenRGB already received Lights Off for this disconnected session.",
  "request-failed": "OpenRGB could not confirm the request.",
  ready: "Waiting for a fresh activity check.",
};
type Control = ReturnType<typeof createNativeOpenRgbControl>;
type Store = ReturnType<typeof createPcModeSelectionStore>;

function localIdleSeconds(): number | null {
  try {
    const state = powerMonitor.getSystemIdleState(600);
    const time = powerMonitor.getSystemIdleTime();
    if (!Number.isSafeInteger(time) || time < 0 || state === "unknown") return null;
    if (state === "active") return Math.min(time, 599);
    return time;
  } catch {
    return null;
  }
}

export function registerNativeRgbRelay(rgb: Control, pcMode: Store) {
  let enabled = false;
  let manualOverride = false;
  let cachedMode: RgbObservation["mode"] = "unknown";
  let modeGeneration = 0;
  let ticking = false;
  let configurationGeneration = 0;
  let reason = REASONS.disabled;
  let timer: ReturnType<typeof setInterval> | undefined;

  function modeChanged() {
    modeGeneration++;
    cachedMode = "unknown";
  }
  async function refreshMode(): Promise<void> {
    const generation = modeGeneration;
    const state = await pcMode.get();
    if (generation === modeGeneration) cachedMode = state.status === "ready" ? state.record?.mode ?? "unknown" : "unknown";
  }
  const relay = createRgbRelay(async (action, allowed) => {
    await refreshMode();
    if (cachedMode !== "work" || !allowed()) return { status: "cancelled", state: rgb.get() };
    manualOverride = true;
    const modeAt = modeGeneration;
    return rgb.apply(action, () => allowed() && cachedMode === "work" && modeAt === modeGeneration);
  });
  function observe(): RgbObservation {
    return {
      enabled, manualOverride, mode: cachedMode, modeGeneration, localIdleSeconds: localIdleSeconds(),
      presence: relay.session.presence(), sessionGeneration: relay.session.revision(),
    };
  }
  const automation = createRgbAutomation((guard) => rgb.apply("off", guard), observe);
  async function tick(): Promise<void> {
    if (ticking || !enabled) return;
    ticking = true;
    try {
      await refreshMode();
      const result = await automation.sample();
      reason = REASONS[result];
    } catch {
      modeChanged();
      reason = REASONS["input-unverified"];
    } finally {
      ticking = false;
    }
  }
  function stop(): void {
    configurationGeneration++;
    relay.stop();
    clearInterval(timer);
    timer = undefined;
    enabled = false;
    reason = REASONS.disabled;
  }
  function state(): RgbRelayStatus {
    const code = relay.getCode();
    return { running: code !== null, code, presence: relay.session.presence(), automation: enabled, manualOverride, reason };
  }
  ipcMain.handle(IPC.rgbRelayStatus, (event) => isTrustedAppMainFrame(event) ? state() : { running: false });
  ipcMain.handle(IPC.rgbRelayControl, async (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event) || process.platform !== "win32") return { running: false };
    if (input === "start") {
      if (relay.getCode()) return state();
      const { executable, off, restore } = rgb.get().configured;
      const focus = BrowserWindow.fromWebContents(event.sender);
      if (!focus || !executable || !off || !restore) { reason = "Choose the local profiles before enabling remote control."; return state(); }
      const confirmedConfiguration = configurationGeneration;
      const consent = await dialog.showMessageBox(focus, {
        type: "question", title: "Allow private lighting control?",
        message: "Allow a paired Mac to request Lights Off and Restore over your private Tailscale network for this Elsewhere session?",
        buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1, noLink: true,
      });
      const config = rgb.get().configured;
      if (consent.response !== 0 || !isTrustedAppMainFrame(event) || confirmedConfiguration !== configurationGeneration || !config.executable || !config.off || !config.restore) return state();
      if (!(await relay.start())) reason = "The local relay port is unavailable.";
    } else if (input === "stop") stop();
    else if (input === "auto-on" && relay.getCode() && !enabled) {
      enabled = true;
      reason = "Waiting for a fresh activity check.";
      timer = setInterval(() => void tick(), 5_000);
      void tick();
    } else if (input === "auto-off") {
      enabled = false;
      clearInterval(timer);
      timer = undefined;
      reason = REASONS.disabled;
    } else if (input === "release") {
      manualOverride = false;
      void tick();
    }
    return state();
  });
  if (process.platform === "win32") {
    powerMonitor.on("suspend", () => { relay.session.invalidate(); modeChanged(); });
    powerMonitor.on("resume", () => { relay.session.invalidate(); modeChanged(); });
    app.on("will-quit", stop);
  }
  return { stop, modeChanged, holdManual: () => { manualOverride = true; reason = REASONS["manual-override"]; } };
}

const CODE = /^[A-Za-z0-9_-]{43}$/;
function validRequest(value: unknown): RgbRemoteClientRequest | null {
  if (!value || typeof value !== "object" || !("type" in value)) return null;
  if (value.type === "connect" && "host" in value && typeof value.host === "string" &&
      "code" in value && typeof value.code === "string" && CODE.test(value.code) && rgbOrigin(value.host)) {
    return { type: "connect", host: value.host, code: value.code };
  }
  if (value.type === "disconnect" || value.type === "off" || value.type === "restore") return { type: value.type };
  return null;
}

export function registerNativeRgbClient() {
  let config: { origin: URL; code: string; session: string } | null = null;
  let state: RgbRemoteClientStatus = { connection: "disconnected", reason: "Pair with the Windows PC to send lighting requests." };
  let pulse: ReturnType<typeof setInterval> | undefined;
  let busy = false;

  async function disconnect(): Promise<void> {
    const connection = config;
    config = null;
    clearInterval(pulse);
    pulse = undefined;
    let acknowledged = false;
    if (connection) acknowledged = (await requestRgb(connection.origin, connection.code, "disconnect", connection.session)).code === 200;
    if (!config) state = { connection: "disconnected", reason: acknowledged ? "Windows confirmed the disconnect." : "Disconnected here; Windows may not have received it." };
  }

  async function heartbeat(): Promise<void> {
    const connection = config;
    if (!connection || busy) return;
    busy = true;
    try {
      const reply = await requestRgb(connection.origin, connection.code, "heartbeat", connection.session);
      if (config !== connection) return;
      if (reply.code !== 200) state = { connection: "unverified", reason: "Windows has not confirmed the connection. Reconnect if this continues." };
      else if (state.connection !== "connected") state = { connection: "connected", reason: "Secure Windows connection confirmed." };
    } finally {
      busy = false;
    }
  }
  ipcMain.handle(IPC.rgbRemoteStatus, (event) => isTrustedAppMainFrame(event) ? state : { connection: "unverified" });
  ipcMain.handle(IPC.rgbRemoteControl, async (event, raw: unknown) => {
    if (!isTrustedAppMainFrame(event) || process.platform !== "darwin") return { connection: "unverified" };
    const input = validRequest(raw);
    if (!input || busy) return state;
    busy = true;
    try {
      if (input.type === "connect") {
        if (config) await disconnect();
        const origin = rgbOrigin(input.host);
        if (!origin || !isTrustedAppMainFrame(event)) return state;
        const reply = await requestRgb(origin, input.code, "connect");
        if (reply.code !== 200 || !reply.session) {
          state = { connection: "unverified", reason: "Pairing did not succeed. Verify private Tailscale Serve and the Windows code." };
          return state;
        }
        config = { origin, code: input.code, session: reply.session };
        state = { connection: "connected", reason: "Secure Windows connection confirmed." };
        pulse = setInterval(() => void heartbeat(), 15_000);
      } else if (input.type === "disconnect") await disconnect();
      else if (RGB_ACTIONS.includes(input.type) && config && state.connection === "connected") {
        const connection = config;
        const reply = await requestRgb(connection.origin, connection.code, input.type, connection.session);
        if (config === connection) {
          state = { ...state, reason: reply.code === 200
            ? "OpenRGB finished the request. Check the lights to confirm."
            : "Windows held the request. Verify Work Mode, pairing and the saved profiles." };
        }
      }
      return state;
    } finally {
      busy = false;
    }
  });
  if (process.platform === "darwin") {
    powerMonitor.on("suspend", () => void disconnect());
    app.on("will-quit", () => void disconnect());
  }
}
