import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { performance } from "node:perf_hooks";
import { PC_PRESENCE_PATH, PRESENCE_LEASE_MS, isPcPresence, type PcPresence, type PcPresencePhoneReading } from "@vmc/shared";

const MAX_BODY_BYTES = 128;
const MAX_SEND_AGE_MS = 75_000;
const MAX_FUTURE_MS = 5_000;
const REQUEST_MS = 3_000;
const TOKEN = /^[a-f0-9]{64}$/;

export function isPresenceToken(value: string): boolean {
  return TOKEN.test(value);
}

function authenticate(request: IncomingMessage, expected: Buffer): boolean {
  const headers = request.headersDistinct.authorization;
  if (headers?.length !== 1) return false;
  const header = headers[0];
  if (!header?.startsWith("Bearer ")) return false;
  const secret = header.slice(7);
  return isPresenceToken(secret) && timingSafeEqual(Buffer.from(secret, "hex"), expected);
}

function finish(response: ServerResponse, statusCode: number): void {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Length": "0",
    Connection: "close",
  });
  response.end();
}

interface PresenceReport {
  state: PcPresence;
  observedAtMs: number;
}

function parseReport(body: Buffer): PresenceReport | null {
  try {
    const value: unknown = JSON.parse(body.toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    if (Object.keys(value).length !== 2 || !("state" in value) || !("observedAtMs" in value)) return null;
    const { state, observedAtMs } = value;
    if (!isPcPresence(state) || typeof observedAtMs !== "number" || !Number.isSafeInteger(observedAtMs)) return null;
    return { state, observedAtMs };
  } catch {
    return null;
  }
}

/** Windows app owns this loopback-only receiver. The caller never starts it by default. */
export function createPcPresenceReceiver(token: string, clock = { wall: Date.now, monotonic: () => performance.now() }) {
  if (!isPresenceToken(token)) throw new Error("Invalid presence token");
  const expected = Buffer.from(token, "hex");
  let stopped = false;
  let suspended = false;
  let failed = false;
  let stale = false;
  let resetAtMs = clock.wall();
  let epoch = 0;
  let latest: (PresenceReport & { acceptedAtMs: number; expiresMonotonicMs: number }) | null = null;
  let newestObservation = Number.NEGATIVE_INFINITY;
  let nextReportMs = Number.NEGATIVE_INFINITY;

  const server = createServer({
    maxHeaderSize: 2048,
    requestTimeout: REQUEST_MS,
    headersTimeout: REQUEST_MS,
    connectionsCheckingInterval: 1_000,
    keepAliveTimeout: 1_000,
  }, (request, response) => {
    if (stopped || suspended || failed) return finish(response, 503);
    if (request.url !== PC_PRESENCE_PATH || request.method !== "POST") return finish(response, 404);
    if (!authenticate(request, expected)) return finish(response, 401);
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers["content-type"] ?? "")) return finish(response, 415);
    const declared = request.headers["content-length"];
    if (request.headers["transfer-encoding"] !== undefined || declared === undefined || !/^\d{1,3}$/.test(declared)) {
      return finish(response, 400);
    }
    const length = Number(declared);
    if (length === 0 || length > MAX_BODY_BYTES) return finish(response, 413);
    const requestedInEpoch = epoch;
    const timeout = setTimeout(() => finish(response, 408), REQUEST_MS);
    timeout.unref();
    response.once("close", () => clearTimeout(timeout));
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      if (response.writableEnded || response.destroyed) return;
      size += chunk.byteLength;
      if (size > length) return finish(response, 413);
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (response.writableEnded || response.destroyed) return;
      if (stopped || suspended || failed || requestedInEpoch !== epoch) return finish(response, 503);
      const report = size === length ? parseReport(Buffer.concat(chunks, size)) : null;
      const now = clock.wall();
      const currentMono = clock.monotonic();
      if (report === null || report.observedAtMs < resetAtMs || report.observedAtMs <= newestObservation ||
        report.observedAtMs > now + MAX_FUTURE_MS || now - report.observedAtMs > MAX_SEND_AGE_MS) {
        return finish(response, 400);
      }
      if (report.state !== "unknown" && currentMono < nextReportMs) return finish(response, 429);
      newestObservation = report.observedAtMs;
      nextReportMs = currentMono + 1_000;
      stale = false;
      latest = {
        ...report,
        acceptedAtMs: now,
        expiresMonotonicMs: currentMono + PRESENCE_LEASE_MS - Math.max(0, now - report.observedAtMs),
      };
      finish(response, 204);
    });
    request.on("error", () => response.destroy());
  });
  server.setTimeout(REQUEST_MS, (socket) => socket.destroy());
  server.maxConnections = 8;
  server.maxRequestsPerSocket = 1;
  server.on("error", () => {
    latest = null;
    // Only a failed bind is permanent; an error on a listening server (e.g. EMFILE on accept) is transient.
    if (!server.listening) failed = true;
  });

  function start(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const onError = () => {
        server.removeListener("listening", onListen);
        reject(new Error("Presence receiver unavailable"));
      };
      const onListen = () => {
        server.removeListener("error", onError);
        const address = server.address();
        if (address === null || typeof address === "string") return reject(new Error("Presence receiver unavailable"));
        resolve(address.port);
      };
      server.once("error", onError);
      server.once("listening", onListen);
      server.listen({ port, host: "127.0.0.1", exclusive: true });
    });
  }

  function reset(pause: boolean): void {
    suspended = pause;
    latest = null;
    stale = false;
    resetAtMs = clock.wall();
    epoch++;
    nextReportMs = Number.NEGATIVE_INFINITY;
    newestObservation = Number.NEGATIVE_INFINITY;
  }

  function readStatus(): PcPresencePhoneReading {
    if (stopped || failed || !server.listening) return { signal: "not-listening", presence: "unknown" };
    if (suspended) return { signal: "paused", presence: "unknown" };
    if (latest === null) return { signal: stale ? "stale" : "waiting", presence: "unknown" };
    const now = clock.wall();
    if (now < latest.acceptedAtMs || now - latest.observedAtMs >= PRESENCE_LEASE_MS || clock.monotonic() >= latest.expiresMonotonicMs) {
      // Don't retain the old Home/Away or its timestamp just to explain why status is now Unknown.
      latest = null;
      stale = true;
      return { signal: "stale", presence: "unknown" };
    }
    return latest.state === "unknown"
      ? { signal: "reported-unknown", presence: "unknown" }
      : { signal: "fresh", presence: latest.state };
  }

  async function close(): Promise<void> {
    stopped = true;
    reset(true);
    expected.fill(0);
    if (!server.listening) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  return { start, read: () => readStatus().presence, readStatus, reset, close };
}
