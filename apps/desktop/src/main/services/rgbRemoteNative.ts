import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, powerMonitor, safeStorage } from "electron";
import { IPC } from "@vmc/shared";
import { normalizeMacName, rgbPcProfileKey, type RgbAwayRequest, type RgbAwayStatus, type RgbRemoteClientRequest, type RgbRelayStatus, type RgbRemoteClientStatus } from "@vmc/shared/rgb";
import { isTrustedAppFrame, isTrustedAppMainFrame } from "../trustedAppFrame";
import type { createNativeOpenRgbControl } from "./openRgb";
import type { createPcModeSelectionStore } from "./pcModeSelection";
import { createRgbAutomation, type RgbEligibility, type RgbObservation } from "./rgbAutomation";
import { MAC_PROBE_MS, createMacHomeDetector, probeMacName } from "./macHome";
import { wslRunning, wslShell } from "./autoSleepNative";
import { createKeyPublisher } from "./rgbPhoneKey";
import { createRgbRelay, requestRgb, rgbOrigin } from "./rgbRelay";
import { createRgbRemoteClient, finishRgbBeforeQuit, scopeRgbRemoteClient } from "./rgbRemoteClient";
import { createRgbPairStore, createRgbRelayStore } from "./rgbPairingStore";
import { requestRgbOverSsh, sshRoute } from "./rgbSshRoute";
import { getForwardConfig, onForwardProfileChange } from "./forwardLoop";
import { getPrefs, onPrefsChange } from "./prefs";

const REASONS: Record<RgbEligibility | "already-requested" | "request-failed" | "no-mac" | "no-setup", string> = {
  disabled: "Lights off when away is turned off.",
  "no-mac": "Enter your Mac's name to detect when you leave.",
  "no-setup": "Choose OpenRGB and both profiles first.",
  "manual-override": "You changed the lights yourself. Automatic Lights Off resumes the next time you leave.",
  "game-mode": "Game Mode keeps the lights as they are.",
  "mac-connected": "A paired Mac is controlling the lights.",
  "at-home": "Your Mac is home. The lights stay as they are.",
  "presence-unknown": "Checking whether your Mac is home…",
  "input-unverified": "Windows input could not be checked, so the lights stay as they are.",
  "waiting-for-idle": "Your Mac is away. Lights go off after ten minutes without anyone using this PC.",
  "already-requested": "Lights Off was sent while you're away.",
  "request-failed": "OpenRGB did not confirm Lights Off. It won't retry until you leave again.",
  ready: "Your Mac is away and this PC is idle. Sending Lights Off…",
};
const KEY_RETRY_MS = 60_000;
const PORT_BUSY = "The local relay port is unavailable.";
type Control = ReturnType<typeof createNativeOpenRgbControl>;
type Store = ReturnType<typeof createPcModeSelectionStore>;
/** Lights turned off under Features: nothing here touches them, not even for the Mac or the phone. */
const wanted = () => getPrefs().features.lights;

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

interface AwaySettings { enabled: boolean; macName: string }
function loadAwaySettings(file: string): AwaySettings {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (raw && typeof raw === "object") {
      const value = raw as Record<string, unknown>;
      const macName = normalizeMacName(value.macName) ?? "";
      return { enabled: value.enabled === true, macName };
    }
  } catch { /* No saved settings yet. */ }
  return { enabled: false, macName: "" };
}

export function registerNativeRgbRelay(rgb: Control, pcMode: Store, userData: string) {
  const settingsFile = join(userData, "rgb-away.json");
  const settings = loadAwaySettings(settingsFile);
  const pairing = createRgbRelayStore(join(userData, "rgb-relay.json"), safeStorage);
  const detector = createMacHomeDetector();
  let overrideGeneration: number | null = null;
  let cachedMode: RgbObservation["mode"] = "unknown";
  let modeGeneration = 0;
  let ticking = false;
  let probing = false;
  let configurationGeneration = 0;
  let relayReason = "";
  let reason = REASONS.disabled;
  let tickTimer: ReturnType<typeof setInterval> | undefined;
  let probeTimer: ReturnType<typeof setInterval> | undefined;
  let keyTimer: ReturnType<typeof setInterval> | undefined;

  function saveSettings(): void {
    const tmp = settingsFile + ".tmp";
    void writeFile(tmp, JSON.stringify({ version: 1, ...settings }), { encoding: "utf8", mode: 0o600 })
      .then(() => rename(tmp, settingsFile)).catch(() => undefined);
  }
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
    if (!wanted() || cachedMode !== "work" || !allowed()) return { status: "cancelled", state: rgb.get() };
    holdManual();
    const modeAt = modeGeneration;
    return rgb.apply(action, () => allowed() && cachedMode === "work" && modeAt === modeGeneration);
  }, undefined, () => rgb.get().lastRequest);
  const enabled = () => settings.enabled && wanted();
  const manualOverride = () => overrideGeneration !== null && overrideGeneration === detector.read().awayGeneration;
  function observe(): RgbObservation {
    const { home, awayGeneration } = detector.read();
    return {
      enabled: enabled(), manualOverride: manualOverride(), mode: cachedMode, modeGeneration,
      remote: relay.session.presence(), home, awayGeneration, localIdleSeconds: localIdleSeconds(),
    };
  }
  const automation = createRgbAutomation((guard) => rgb.apply("off", guard), observe);
  const configured = () => rgb.get().configured;

  async function probe(): Promise<void> {
    const name = settings.macName;
    if (probing || !name) return;
    probing = true;
    try {
      let result = await probeMacName(name, (host) => lookup(host));
      // Windows can fail the first multicast lookup after a quiet period; one quick retry avoids a false "unknown".
      if (result === "error") {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        result = await probeMacName(name, (host) => lookup(host));
      }
      if (name === settings.macName) detector.record(result);
    } finally {
      probing = false;
    }
  }
  async function tick(): Promise<void> {
    if (ticking) return;
    if (!enabled()) { reason = REASONS.disabled; return; }
    if (!settings.macName) { reason = REASONS["no-mac"]; return; }
    if (!configured()) { reason = REASONS["no-setup"]; return; }
    ticking = true;
    try {
      await refreshMode();
      reason = REASONS[await automation.sample()];
    } catch {
      modeChanged();
      reason = REASONS["input-unverified"];
    } finally {
      ticking = false;
    }
  }
  /** Probing runs whenever a Mac name is saved, so the card can show home/away before automation is on. */
  function schedule(): void {
    const windows = process.platform === "win32";
    const watch = windows && wanted() && settings.macName !== "";
    const act = watch && enabled();
    if (watch && !probeTimer) {
      probeTimer = setInterval(() => void probe(), MAC_PROBE_MS);
      void probe();
    } else if (!watch && probeTimer) {
      clearInterval(probeTimer);
      probeTimer = undefined;
    }
    if (act && !tickTimer) tickTimer = setInterval(() => void tick(), 5_000);
    else if (!act && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = undefined;
    }
    void tick();
  }
  function holdManual(): void {
    overrideGeneration = detector.read().awayGeneration;
    reason = REASONS["manual-override"];
  }
  /** Revokes the pairing: stops listening and forgets the code. */
  function stopRelay(): void {
    configurationGeneration++;
    relay.stop();
    pairing.clear();
  }
  /** After a restart, listens again for the Mac that was already allowed. Only Revoke or a changed setup ends it. */
  async function resumeRelay(): Promise<void> {
    const code = pairing.load();
    if (!code) return;
    const startedConfiguration = configurationGeneration;
    await rgb.ready;
    if (startedConfiguration !== configurationGeneration || relay.getCode() || !rgb.get().configured) return;
    relayReason = (await relay.start(code)) ? "" : PORT_BUSY;
  }
  function awayState(): RgbAwayStatus {
    const { home, lastSeenMinutes } = detector.read();
    return {
      supported: process.platform === "win32", enabled: settings.enabled, macName: settings.macName,
      home: settings.macName ? home : "unknown", lastSeenMinutes: settings.macName ? lastSeenMinutes : null,
      manualOverride: manualOverride(), reason,
    };
  }
  function relayState(): RgbRelayStatus {
    const code = relay.getCode();
    return { running: code !== null, code, presence: relay.session.presence(), reason: relayReason };
  }

  /** The phone server in WSL can switch the lights too, under the same rules as a paired Mac. */
  async function allowPhone(): Promise<void> {
    await rgb.ready;
    const allow = () => relay.allowPhone(async () => {
      await refreshMode();
      const { configured: setUp, lastRequest: last } = rgb.get();
      return { setUp: setUp && wanted(), work: cachedMode === "work", last };
    });
    const publish = createKeyPublisher({ running: wslRunning, shell: wslShell });
    let key: string | null = null;
    const attempt = async () => {
      // Null while another copy of Elsewhere answers on this PC.
      key ??= await allow();
      if (key && await publish(key)) clearInterval(keyTimer);
    };
    keyTimer = setInterval(() => void attempt(), KEY_RETRY_MS);
    void attempt();
  }

  ipcMain.handle(IPC.rgbAwayStatus, (event) => isTrustedAppMainFrame(event) ? awayState() : { supported: false });
  ipcMain.handle(IPC.rgbAwayControl, async (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event) || process.platform !== "win32" || !input || typeof input !== "object") return awayState();
    const request = input as Partial<RgbAwayRequest> & { name?: unknown };
    if (request.type === "set-mac") {
      const name = request.name === "" ? "" : normalizeMacName(request.name);
      if (name === null) { reason = "That isn't a Mac local name. Copy it from System Settings > General > Sharing on the Mac."; return awayState(); }
      if (name !== settings.macName) {
        settings.macName = name;
        detector.reset();
        saveSettings();
      }
    } else if (request.type === "enable" || request.type === "disable") {
      settings.enabled = request.type === "enable";
      saveSettings();
    } else if (request.type === "release") {
      overrideGeneration = null;
    }
    schedule();
    await probe();
    await tick();
    return awayState();
  });
  ipcMain.handle(IPC.rgbRelayStatus, (event) => isTrustedAppMainFrame(event) ? relayState() : { running: false });
  ipcMain.handle(IPC.rgbRelayControl, async (event, input: unknown) => {
    if (!isTrustedAppMainFrame(event) || process.platform !== "win32") return { running: false };
    if (input === "start") {
      if (relay.getCode()) return relayState();
      const focus = BrowserWindow.fromWebContents(event.sender);
      if (!focus || !rgb.get().configured) { relayReason = "Choose the local profiles before enabling remote control."; return relayState(); }
      const confirmedConfiguration = configurationGeneration;
      const consent = await dialog.showMessageBox(focus, {
        type: "question", title: "Allow private lighting control?",
        message: "Allow your paired Mac to request Lights Off and Restore?",
        detail: "It stays allowed after a restart, until you revoke the pairing or change the profiles.",
        buttons: ["Allow", "Cancel"], defaultId: 1, cancelId: 1, noLink: true,
      });
      if (consent.response !== 0 || !isTrustedAppMainFrame(event) || confirmedConfiguration !== configurationGeneration || !rgb.get().configured) return relayState();
      if (!(await relay.start())) relayReason = PORT_BUSY;
      else {
        const code = relay.getCode();
        relayReason = code && pairing.save(code) ? "" : "Windows could not save this pairing, so it ends when Elsewhere closes.";
      }
    } else if (input === "stop") {
      stopRelay();
      relayReason = "";
    }
    return relayState();
  });
  if (process.platform === "win32") {
    powerMonitor.on("suspend", () => { relay.session.invalidate(); modeChanged(); detector.reset(); });
    powerMonitor.on("resume", () => { relay.session.invalidate(); modeChanged(); detector.reset(); void probe(); });
    app.on("will-quit", () => { relay.close(); clearInterval(probeTimer); clearInterval(tickTimer); clearInterval(keyTimer); });
    schedule();
    onPrefsChange(schedule);
    void resumeRelay();
    void allowPhone();
  }
  return { stop: stopRelay, modeChanged, holdManual };
}

const CODE = /^[A-Za-z0-9_-]{43}$/;
function validRequest(value: unknown): RgbRemoteClientRequest | null {
  if (!value || typeof value !== "object" || !("type" in value)) return null;
  if (value.type === "connect" && "host" in value && typeof value.host === "string" &&
      "code" in value && typeof value.code === "string" && CODE.test(value.code) && rgbOrigin(value.host)) {
    return { type: "connect", host: value.host, code: value.code };
  }
  if (value.type === "connect-ssh" && "code" in value && typeof value.code === "string" && CODE.test(value.code)) {
    return { type: "connect-ssh", code: value.code };
  }
  if (value.type === "reconnect" || value.type === "disconnect" || value.type === "forget" || value.type === "off" || value.type === "restore") return { type: value.type };
  return null;
}

export function registerNativeRgbClient(userData: string) {
  const saved = createRgbPairStore(join(userData, "rgb-pairing.json"));
  // ssh:// routes go through the selected PC's SSH connection; everything else is the Tailscale HTTPS relay.
  const client = createRgbRemoteClient((origin, token, operation, session) =>
    origin.protocol === "ssh:" ? requestRgbOverSsh(origin, token, operation, session) : requestRgb(origin, token, operation, session));
  const scoped = scopeRgbRemoteClient(client, () => {
    const { kind, profileId, target } = getForwardConfig();
    return kind === "pc" && profileId && target ? rgbPcProfileKey(profileId, target.host, target.user) : null;
  }, (profile) => {
    const pair = saved.get(profile);
    if (pair) client.resume(pair);
  });
  const trustedMac = (event: Parameters<typeof isTrustedAppMainFrame>[0]) => process.platform === "darwin" && isTrustedAppMainFrame(event);
  const quickMac = (event: Parameters<typeof isTrustedAppFrame>[0]) => process.platform === "darwin" && isTrustedAppFrame(event);
  ipcMain.handle(IPC.rgbRemoteStatus, (event, profileKey: unknown) => scoped.status(quickMac(event) ? profileKey : null));
  ipcMain.handle(IPC.rgbRemoteControl, (event, profileKey: unknown, raw: unknown) => {
    if (!quickMac(event)) return scoped.status(null);
    const input = validRequest(raw);
    if (!input) return scoped.status(profileKey);
    // The menu bar only switches the lights. Pairing stays in the main window.
    if (input.type !== "off" && input.type !== "restore" && !trustedMac(event)) return scoped.status(profileKey);
    return scoped.run(profileKey, async () => {
      const result = await perform(input);
      // Save only while this PC is still the selected one: the client's pairing belongs to the selection.
      if (typeof profileKey === "string" && scoped.syncSelection() === profileKey) saved.set(profileKey, client.pairing());
      return result;
    });
  });
  async function perform(input: RgbRemoteClientRequest): Promise<RgbRemoteClientStatus> {
    if (input.type === "connect") {
      const origin = rgbOrigin(input.host);
      return origin ? client.connect({ origin, code: input.code }) : client.status();
    }
    if (input.type === "connect-ssh") {
      const { target } = getForwardConfig();
      const origin = target ? sshRoute(target) : null;
      return origin ? client.connect({ origin, code: input.code }) : client.status();
    }
    if (input.type === "reconnect") return client.reconnect();
    if (input.type === "disconnect" || input.type === "forget") {
      await client.disconnect({ keepPairing: input.type === "disconnect" });
      return client.status();
    }
    return client.request(input.type);
  }
  if (process.platform === "darwin") {
    const stopListening = onForwardProfileChange(scoped.syncSelection);
    app.once("will-quit", stopListening);
    powerMonitor.on("suspend", () => void client.disconnect({ keepPairing: true }));
  }
  return () => process.platform === "darwin" ? finishRgbBeforeQuit(client) : null;
}
