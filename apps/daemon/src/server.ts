import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { PhonePowerSchema } from "@vmc/shared/phone";
import { picture } from "./icons";
import type { Pc } from "./pc";

const MAX_BODY = 1_000;
const digest = (value: string) => createHash("sha256").update(value).digest();

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let text = "";
  for await (const chunk of req) {
    text += String(chunk);
    if (text.length > MAX_BODY) throw new Error("Too large");
  }
  return JSON.parse(text) as unknown;
}

/** Every request needs the secret from pairing. Nothing here deletes files or runs text sent by the phone. */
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
      if (route === "POST /v1/stay-on") return send(res, 200, await pc.stayOn());
      if (route === "POST /v1/power") {
        const input = PhonePowerSchema.safeParse(await readJson(req).catch(() => null));
        return input.success ? send(res, 200, await pc.power(input.data.action, input.data.force)) : send(res, 400, { error: "Unknown request." });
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
