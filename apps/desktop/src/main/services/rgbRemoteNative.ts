import { app, BrowserWindow, dialog, ipcMain, powerMonitor } from "electron";
import { IPC } from "@vmc/shared";
import { rgbPcProfileKey, type RgbRemoteClientRequest, type RgbRelayStatus } from "@vmc/shared/rgb";
import { isTrustedAppMainFrame } from "../trustedAppFrame";
import type { createNativeOpenRgbControl } from "./openRgb";
import type { createPcModeSelectionStore } from "./pcModeSelection";
import { createRgbAutomation, type RgbObservation } from "./rgbAutomation";
import { createRgbRelay, rgbOrigin } from "./rgbRelay";
import { createRgbRemoteClient, finishRgbBeforeQuit, scopeRgbRemoteClient } from "./rgbRemoteClient";
import { getForwardConfig, onForwardProfileChange } from "./forwardLoop";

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
  if (value.type === "reconnect" || value.type === "disconnect" || value.type === "off" || value.type === "restore") return { type: value.type };
  return null;
}

export function registerNativeRgbClient() {
  const client = createRgbRemoteClient();
  const scoped = scopeRgbRemoteClient(client, () => {
    const { kind, profileId, target } = getForwardConfig();
    return kind === "pc" && profileId && target ? rgbPcProfileKey(profileId, target.host, target.user) : null;
  });
  const trustedMac = (event: Parameters<typeof isTrustedAppMainFrame>[0]) => process.platform === "darwin" && isTrustedAppMainFrame(event);
  ipcMain.handle(IPC.rgbRemoteStatus, (event, profileKey: unknown) => scoped.status(trustedMac(event) ? profileKey : null));
  ipcMain.handle(IPC.rgbRemoteControl, (event, profileKey: unknown, raw: unknown) => {
    if (!trustedMac(event)) return scoped.status(null);
    const input = validRequest(raw);
    if (!input) return scoped.status(profileKey);
    return scoped.run(profileKey, async () => {
      if (input.type === "connect") {
        const origin = rgbOrigin(input.host);
        return origin ? client.connect({ origin, code: input.code }) : client.status();
      }
      if (input.type === "reconnect") return client.reconnect();
      if (input.type === "disconnect") { await client.disconnect(); return client.status(); }
      return client.action(input.type);
    });
  });
  if (process.platform === "darwin") {
    const stopListening = onForwardProfileChange(scoped.syncSelection);
    app.once("will-quit", stopListening);
    powerMonitor.on("suspend", () => void client.disconnect());
  }
  return () => process.platform === "darwin" ? finishRgbBeforeQuit(client) : null;
}
