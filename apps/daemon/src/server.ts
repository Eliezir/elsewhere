import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { PhoneIdleSchema, PhoneLightsInputSchema, PhonePowerSchema, PhoneSpaceCleanSchema } from "@vmc/shared/phone";
import { picture } from "./icons";
import type { Pc } from "./pc";

const MAX_BODY = 1_000;
/** A list of what to clear. */
const MAX_LIST = 200_000;
const digest = (value: string) => createHash("sha256").update(value).digest();

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage, limit = MAX_BODY): Promise<unknown> {
  let text = "";
  let tooLarge = false;
  // Read to the end without keeping it: stopping early would cut the connection before the answer.
  for await (const chunk of req) {
    tooLarge ||= text.length + (chunk as Buffer).length > limit;
    if (!tooLarge) text += String(chunk);
  }
  if (tooLarge) throw new Error("Too large");
  return JSON.parse(text) as unknown;
}

/**
 * Every request needs the secret from pairing. Nothing here runs text sent by the phone. It can only clear what the server's own
 * scan offered, and the cleanup engine checks each item again first.
 */
export function createPhoneServer(token: string, pc: Pc): Server {
  if (token.length < 43) throw new Error("The phone server needs a full-length token.");
  const expected = digest(`Bearer ${token}`);
  const server = createServer((req, res) => {
    void (async () => {
      if (!timingSafeEqual(digest(req.headers.authorization ?? ""), expected)) return send(res, 401, { error: "Pair this phone again." });
      const route = `${req.method} ${req.url}`;
      if (route === "GET /v1/status") return send(res, 200, await pc.status(req.socket.remoteAddress));
      const icon = /^GET \/v1\/icon\/([a-f0-9]{16})$/.exec(route)?.[1];
      const png = icon ? picture(icon) : null;
      if (png) {
        res.writeHead(200, { "content-type": "image/png", "content-length": png.length });
        return void res.end(png);
      }
      if (route === "POST /v1/power/cancel") return send(res, 200, await pc.cancel());
      if (route === "POST /v1/stay-on") return send(res, 200, await pc.stayOn());
      if (route === "GET /v1/lights") return send(res, 200, await pc.lights());
      if (route === "GET /v1/space") return send(res, 200, pc.space.read());
      if (route === "POST /v1/space/scan") return send(res, 200, pc.space.scan());
      if (req.method === "POST") {
        const body = await readJson(req, req.url === "/v1/space/clean" ? MAX_LIST : MAX_BODY).catch(() => null);
        const unknown = () => send(res, 400, { error: "Unknown request." });
        if (req.url === "/v1/power") {
          const input = PhonePowerSchema.safeParse(body);
          return input.success ? send(res, 200, await pc.power(input.data.action, input.data.force)) : unknown();
        }
        if (req.url === "/v1/idle") {
          const input = PhoneIdleSchema.safeParse(body);
          return input.success ? send(res, 200, await pc.whenIdle(input.data)) : unknown();
        }
        if (req.url === "/v1/lights") {
          const input = PhoneLightsInputSchema.safeParse(body);
          return input.success ? send(res, 200, await pc.lights(input.data.action)) : unknown();
        }
        if (req.url === "/v1/space/clean") {
          const input = PhoneSpaceCleanSchema.safeParse(body);
          if (!input.success) return unknown();
          const started = pc.space.clean(input.data);
          return started ? send(res, 200, started) : send(res, 409, { error: "The list changed. Scan again." });
        }
      }
      return send(res, 404, { error: "Not found." });
    })().catch(() => {
      if (!res.headersSent) send(res, 500, { error: "Something went wrong on the PC." });
    });
  });
  server.requestTimeout = 10_000;
  server.maxConnections = 20;
  return server;
}
