import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { HELPER_PORT } from "@vmc/shared/helper";

export interface HelperConfig { token: string; mac: string; name: string }

const RETRY_MS = 30_000;
const digest = (value: string) => createHash("sha256").update(value).digest();
/** A comparison that takes as long for a wrong token as for the right one. */
const accepts = (header: string | undefined, token: string) => timingSafeEqual(digest(header ?? ""), digest(`Bearer ${token}`));

/**
 * The home helper's side: it can say which PC it wakes, and wake it. A request never names a PC, so whoever has
 * the code can only wake the one chosen on this computer. It listens on this computer's Tailscale address and no other.
 */
export function createHelperServer(deps: {
  /** This computer's Tailscale address, or null while Tailscale is off. */
  address: () => Promise<string | null>;
  /** Whether this computer still has that address. */
  has: (address: string) => boolean;
  wake: (mac: string) => Promise<void>;
}, port = HELPER_PORT) {
  let config: HelperConfig | null = null;
  let open: { server: Server; host: string } | null = null;
  let problem: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let syncing: Promise<void> | null = null;

  function send(res: ServerResponse, code: number, body: object): void {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", Connection: "close" });
    res.end(JSON.stringify(body));
  }
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const now = config;
    if (!now || !accepts(req.headers.authorization, now.token)) return send(res, 401, { error: "Not paired." });
    if (req.method === "GET" && req.url === "/v1/helper") return send(res, 200, { version: 1, name: now.name });
    if (req.method !== "POST" || req.url !== "/v1/wake") return send(res, 404, { error: "Not found." });
    if (await wake(now.mac)) send(res, 200, { ok: true });
    else send(res, 502, { error: "Couldn't send the wake packet." });
  }
  async function wake(mac: string): Promise<boolean> {
    try {
      await deps.wake(mac);
      if (open) problem = null;
      return true;
    } catch (error) {
      problem = error instanceof Error ? error.message : "Couldn't send the wake packet.";
      return false;
    }
  }
  function close(): void {
    open?.server.close();
    open?.server.closeAllConnections();
    open = null;
  }
  async function listen(host: string): Promise<void> {
    const server = createServer({ requestTimeout: 5_000, headersTimeout: 5_000, keepAliveTimeout: 1_000, maxHeaderSize: 4_096 }, (req, res) => {
      void handle(req, res).catch(() => res.destroy());
    });
    server.maxConnections = 8;
    const failure = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      server.once("error", resolve);
      server.listen(port, host, () => resolve(null));
    });
    if (failure) {
      server.close();
      problem = failure.code === "EADDRINUSE" ? `Another app on this computer uses port ${port}.` : "Couldn't start on this computer's Tailscale address.";
      return;
    }
    server.on("error", close);
    open = { server, host };
    problem = null;
  }
  async function look(): Promise<void> {
    if (open && deps.has(open.host)) return;
    close();
    const host = await deps.address().catch(() => null);
    if (!config) return;
    if (host === null) {
      problem = "Turn Tailscale on in this computer, so your phone can reach it.";
      return;
    }
    await listen(host);
    // Turned off while it was starting.
    if (!config) close();
  }
  /** Tailscale can start after Elsewhere, or get another address. */
  const sync = (): Promise<void> => (syncing ??= look().finally(() => { syncing = null; }));

  return {
    async start(next: HelperConfig): Promise<void> {
      config = next;
      timer ??= setInterval(() => void sync(), RETRY_MS);
      await sync();
    },
    stop(): void {
      config = null;
      problem = null;
      if (timer) clearInterval(timer);
      timer = null;
      close();
    },
    sync,
    /** Sends the packet once now, because macOS asks for its Local Network permission the first time. */
    async tryOnce(): Promise<void> {
      if (config) await wake(config.mac);
    },
    status: () => ({ on: config !== null, address: open?.host ?? null, port: (open?.server.address() as { port: number } | null | undefined)?.port ?? port, problem }),
  };
}
