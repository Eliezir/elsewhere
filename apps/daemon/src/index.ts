import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isTailscaleHost, pairLink, PHONE_PORT } from "@vmc/shared/phone";
import QRCode from "qrcode";
import { realPc, restoreIdle } from "./pc";
import { createPhoneServer } from "./server";

const folder = join(homedir(), ".vmc");
const tokenFile = join(folder, "phone-token");

function readToken(): string | null {
  try {
    return readFileSync(tokenFile, "utf8").trim() || null;
  } catch {
    return null;
  }
}

function newToken(): string {
  const token = randomBytes(32).toString("base64url");
  mkdirSync(folder, { recursive: true });
  writeFileSync(tokenFile, token, { mode: 0o600 });
  return token;
}

function tailscaleAddress(): string {
  const host = execFileSync("tailscale", ["ip", "-4"], { encoding: "utf8" }).trim().split("\n")[0] ?? "";
  if (!isTailscaleHost(host)) throw new Error("Tailscale isn't connected in WSL.");
  return host;
}

const command = process.argv[2] ?? "serve";
const host = tailscaleAddress();
if (command === "pair") {
  // The QR code is the key to this server: anyone who scans it can control the PC's power.
  const token = readToken() ?? newToken();
  const link = pairLink({ host, port: PHONE_PORT, token });
  console.log(process.argv[3] === "--link" ? link : await QRCode.toString(link, { type: "terminal", small: true }));
} else if (command === "reset") {
  newToken();
  console.log("Every phone is unpaired. Restart the server, then pair again.");
} else {
  const token = readToken() ?? newToken();
  createPhoneServer(token, realPc).listen(PHONE_PORT, host, () => console.log(`Listening on ${host}:${PHONE_PORT}`));
  restoreIdle().then(({ state, action, idleMinutes }) => console.log(state === "off" ? "When idle: stays on" : `When idle: ${action} after ${idleMinutes} minutes`), (error) => console.error("Couldn't restore the idle watcher:", error));
}
