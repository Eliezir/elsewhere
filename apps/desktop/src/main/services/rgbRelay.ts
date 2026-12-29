import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { request as requestHttps } from "node:https";
import { performance } from "node:perf_hooks";
import { RGB_RELAY_PORT, rgbLast, type RgbAction, type RgbPhoneLights, type RgbPresence, type RgbRemoteOperation, type RgbResult } from "@vmc/shared/rgb";

const LOCATION = "/elsewhere-rgb/v1/";
const SESSION_FRESH_MS = 45_000;
const CODE = /^[A-Za-z0-9_-]{43}$/;
const makeCode = () => randomBytes(32).toString("base64url");
/** The lights part of an answer. An older PC doesn't send it. */
export function answeredLights(body: unknown): Pick<RelayResponse, "last"> {
  return body && typeof body === "object" && "last" in body ? { last: rgbLast(body.last) } : {};
}
/** The phone's requests, relayed by the server in WSL. */
const PHONE = "phone/";
const OPERATIONS = ["connect", "heartbeat", "disconnect", "off", "restore"] as const;

export function rgbOrigin(raw: unknown): URL | null {
  // Keep a single HTTPS origin; never follow redirects, and never accept an arbitrary web service.
  if (typeof raw !== "string" || !/^(?:https:\/\/)?[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.ts\.net\/?$/i.test(raw)) return null;
  const normalized = raw.toLowerCase();
  return new URL(normalized.startsWith("https://") ? normalized : `https://${normalized}`);
}

function matches(left: string, right: string): boolean {
  return left.length === 43 && right.length === 43 && CODE.test(left) && CODE.test(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right));
}

export type RelayResponse = { code: 200 | 403 | 409; session?: string; last?: RgbAction | null };
export type RelayRequest = (operation: RgbRemoteOperation, token: string, session: string) => Promise<RelayResponse>;

export function createRgbSession(now = () => performance.now(), key = makeCode) {
  let id: string | null = null;
  let seen: number | null = null;
  let explicitClose = false;
  let revision = 0;
  const presence = (): RgbPresence => {
    if (explicitClose) return "disconnected";
    if (id && seen !== null && now() >= seen && now() - seen <= SESSION_FRESH_MS) return "connected";
    return "unknown";
  };
  function connect(): string {
    id = key();
    seen = now();
    explicitClose = false;
    revision++;
    return id;
  }
  function touch(candidate: string, close: boolean): boolean {
    if (!id || !matches(candidate, id) || presence() !== "connected") return false;
    if (close) {
      id = null;
      seen = null;
      explicitClose = true;
      revision++;
    } else seen = now();
    return true;
  }
  function invalidate(): void {
    explicitClose = false;
    id = null;
    seen = null;
    revision++;
  }
  return { connect, touch, invalidate, presence, revision: () => revision };
}

export function createRgbRelay(apply: (action: RgbAction, allowed: () => boolean) => Promise<RgbResult>, port = RGB_RELAY_PORT, last: () => RgbAction | null = () => null) {
  const session = createRgbSession();
  let server: Server | null = null;
  let listening: Promise<boolean> | null = null;
  let token: string | null = null;
  let phone: { key: string; lights: () => Promise<RgbPhoneLights> } | null = null;
  let generation = 0;

  function send(res: ServerResponse, code: number, body: object = {}): void {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", Connection: "close" });
    res.end(JSON.stringify(body));
  }
  /** One request at a time, with no session: a phone that looks at the lights isn't someone using this PC. */
  async function handlePhone(op: string, key: string, res: ServerResponse): Promise<void> {
    const allowed = () => phone?.key === key;
    const current = phone;
    if (!current || !matches(key, current.key)) return send(res, 403);
    if (op === "status") return send(res, 200, await current.lights());
    if (op !== "off" && op !== "restore") return send(res, 403);
    const outcome = await apply(op, allowed);
    send(res, outcome.status === "requested" ? 200 : 409, await current.lights());
  }
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.socket.remoteAddress !== "127.0.0.1" || req.method !== "POST" ||
        req.headers.origin || req.headers["transfer-encoding"] ||
        (req.headers["content-length"] && req.headers["content-length"] !== "0")) {
      send(res, 403);
      return;
    }
    const op = OPERATIONS.find((action) => req.url === LOCATION + action);
    const auth = req.headers.authorization;
    if (req.url?.startsWith(LOCATION + PHONE) && typeof auth === "string" && auth.startsWith("Bearer ")) {
      return handlePhone(req.url.slice((LOCATION + PHONE).length), auth.slice(7), res);
    }
    if (!token || !op || typeof auth !== "string" || !auth.startsWith("Bearer ") || !matches(auth.slice(7), token)) {
      send(res, 403);
      return;
    }
    if (op === "connect") {
      send(res, 200, { session: session.connect(), last: last() });
      return;
    }
    const id = req.headers["x-elsewhere-rgb-session"];
    if (typeof id !== "string" || !session.touch(id, op === "disconnect")) {
      send(res, 409);
      return;
    }
    if (op === "disconnect" || op === "heartbeat") {
      send(res, 200, { last: last() });
      return;
    }
    const boundToken = token;
    const revision = session.revision();
    const outcome = await apply(op, () => token === boundToken && session.revision() === revision && session.presence() === "connected");
    send(res, outcome.status === "requested" ? 200 : 409, { last: last() });
  }
  function listen(): Promise<boolean> {
    if (server) return Promise.resolve(true);
    return (listening ??= (async () => {
      const instance = createServer({ requestTimeout: 5_000, headersTimeout: 5_000, keepAliveTimeout: 1_000, maxHeaderSize: 2048 },
        (req, res) => { void handle(req, res).catch(() => { if (!res.headersSent) send(res, 409); else res.destroy(); }); });
      instance.maxConnections = 8;
      try {
        await new Promise<void>((resolve, reject) => {
          instance.once("error", reject);
          instance.listen(port, "127.0.0.1", () => { instance.off("error", reject); resolve(); });
        });
        server = instance;
        return true;
      } catch {
        instance.close();
        return false;
      } finally {
        listening = null;
      }
    })());
  }
  /** Nobody is allowed in anymore, so nothing needs to listen. */
  function closeIfUnused(): void {
    if (token || phone || !server) return;
    server.close();
    server.closeAllConnections();
    server = null;
  }
  /** `saved` is the code of an existing pairing; without it a new code is made. */
  async function start(saved?: string): Promise<boolean> {
    if (token) return true;
    const started = generation;
    if (!await listen()) return false;
    if (generation !== started) { closeIfUnused(); return false; }
    token ??= saved && CODE.test(saved) ? saved : makeCode();
    session.invalidate();
    return true;
  }
  /** Ends the Mac's pairing. The phone's key has nothing to do with it and keeps working. */
  function stop(): void {
    generation++;
    token = null;
    session.invalidate();
    closeIfUnused();
  }
  /** Lets the phone server in WSL switch the lights with a key made for this run. Null when nothing can listen. */
  async function allowPhone(lights: () => Promise<RgbPhoneLights>): Promise<string | null> {
    if (!await listen()) return null;
    phone = { key: makeCode(), lights };
    return phone.key;
  }
  function close(): void {
    phone = null;
    stop();
  }
  return { start, stop, allowPhone, close, session, getCode: () => token, address: () => server?.address() ?? null };
}

export async function requestRgb(origin: URL, token: string, operation: RgbRemoteOperation, session = ""): Promise<RelayResponse> {
  if (!rgbOrigin(origin.origin) || !CODE.test(token) || !OPERATIONS.includes(operation) || (session && !CODE.test(session))) return { code: 403 };
  return new Promise((resolve) => {
    const target = new URL(LOCATION + operation, origin.origin);
    const req = requestHttps(target, {
      method: "POST", rejectUnauthorized: true, maxHeaderSize: 2048,
      headers: { authorization: `Bearer ${token}`, "x-elsewhere-rgb-session": session, "content-length": "0" },
    }, (response) => {
      if (response.statusCode !== 200) {
        response.destroy();
        resolve({ code: response.statusCode === 403 ? 403 : 409 });
        return;
      }
      let data = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        data += chunk;
        if (data.length > 256) { response.destroy(); resolve({ code: 409 }); }
      });
      response.on("error", () => resolve({ code: 409 }));
      response.on("aborted", () => resolve({ code: 409 }));
      response.on("end", () => {
        try {
          const decoded: unknown = JSON.parse(data);
          if (operation !== "connect") { resolve({ code: 200, ...answeredLights(decoded) }); return; }
          if (decoded && typeof decoded === "object" && "session" in decoded && typeof decoded.session === "string" && CODE.test(decoded.session)) {
            resolve({ code: 200, session: decoded.session, ...answeredLights(decoded) });
            return;
          }
        } catch { /* Only accept the documented result. */ }
        resolve({ code: operation === "connect" ? 409 : 200 });
      });
    });
    const deadline = setTimeout(() => req.destroy(), 5_000);
    req.on("close", () => clearTimeout(deadline));
    req.on("error", () => resolve({ code: 409 }));
    req.end();
  });
}
