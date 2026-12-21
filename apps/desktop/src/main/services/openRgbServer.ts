import { connect, type Socket } from "node:net";

/** OpenRGB's own SDK server. Elsewhere only connects to it on this PC's loopback address. */
export const OPENRGB_HOST = "127.0.0.1";
export const OPENRGB_PORT = 6742;

const MAGIC = "ORGB";
const REQUEST_PROTOCOL_VERSION = 40;
const SET_CLIENT_NAME = 50;
const REQUEST_PROFILE_LIST = 150;
const REQUEST_LOAD_PROFILE = 152;
/** Profiles over the network arrived in protocol 2. Newer servers answer with min(ours, theirs). */
const CLIENT_PROTOCOL = 4;
const MIN_PROTOCOL = 2;
const MAX_PACKET = 1024 * 1024;
const MAX_PROFILES = 256;
const MAX_NAME = 128;

export type OpenRgbServerError = "unreachable" | "unsupported" | "protocol";

export class OpenRgbServerFailure extends Error {
  constructor(readonly kind: OpenRgbServerError) {
    super(`OpenRGB server ${kind}`);
  }
}

export function isProfileName(name: unknown): name is string {
  return typeof name === "string" && name.length > 0 && name.length <= MAX_NAME && name === name.trim()
    && ![...name].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
}

function packet(id: number, body: Buffer = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(16);
  header.write(MAGIC, 0, "ascii");
  header.writeUInt32LE(0, 4);
  header.writeUInt32LE(id, 8);
  header.writeUInt32LE(body.length, 12);
  return Buffer.concat([header, body]);
}

export function parseProfileList(body: Buffer): string[] {
  if (body.length < 6) throw new OpenRgbServerFailure("protocol");
  const count = body.readUInt16LE(4);
  if (count > MAX_PROFILES) throw new OpenRgbServerFailure("protocol");
  const names: string[] = [];
  let offset = 6;
  for (let i = 0; i < count; i++) {
    if (offset + 2 > body.length) throw new OpenRgbServerFailure("protocol");
    const length = body.readUInt16LE(offset);
    offset += 2;
    if (length < 1 || offset + length > body.length || body[offset + length - 1] !== 0) throw new OpenRgbServerFailure("protocol");
    const name = body.subarray(offset, offset + length - 1).toString("utf8");
    offset += length;
    if (isProfileName(name) && !names.includes(name)) names.push(name);
  }
  return names;
}

interface Session {
  request(id: number, body?: Buffer): Promise<Buffer>;
  send(id: number, body?: Buffer): void;
}

/**
 * Opens one short connection, runs `work`, and always closes it. Unrelated packets the server
 * pushes (device updates) are skipped; a reply that never arrives fails within `timeoutMs`.
 */
export async function withOpenRgbServer<T>(work: (session: Session) => Promise<T>, options: { port?: number; timeoutMs?: number } = {}): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 3_000;
  const socket: Socket = connect({ host: OPENRGB_HOST, port: options.port ?? OPENRGB_PORT });
  let buffer = Buffer.alloc(0);
  let failure: Error | null = null;
  const waiters: Array<{ id: number; resolve: (body: Buffer) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }> = [];
  const fail = (error: Error) => {
    failure ??= error;
    for (const waiter of waiters.splice(0)) { clearTimeout(waiter.timer); waiter.reject(failure); }
    socket.destroy();
  };
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 16) {
      if (buffer.toString("ascii", 0, 4) !== MAGIC) return fail(new OpenRgbServerFailure("protocol"));
      const length = buffer.readUInt32LE(12);
      if (length > MAX_PACKET) return fail(new OpenRgbServerFailure("protocol"));
      if (buffer.length < 16 + length) return;
      const id = buffer.readUInt32LE(8);
      const body = Buffer.from(buffer.subarray(16, 16 + length));
      buffer = buffer.subarray(16 + length);
      const index = waiters.findIndex((waiter) => waiter.id === id);
      if (index >= 0) {
        const [waiter] = waiters.splice(index, 1);
        if (waiter) { clearTimeout(waiter.timer); waiter.resolve(body); }
      }
    }
  });
  socket.on("error", () => fail(new OpenRgbServerFailure("unreachable")));
  socket.on("close", () => fail(new OpenRgbServerFailure("unreachable")));

  const session: Session = {
    send(id, body) { socket.write(packet(id, body)); },
    request(id, body) {
      if (failure) return Promise.reject(failure);
      return new Promise<Buffer>((resolve, reject) => {
        const timer = setTimeout(() => {
          const index = waiters.findIndex((waiter) => waiter.timer === timer);
          if (index >= 0) waiters.splice(index, 1);
          reject(new OpenRgbServerFailure(id === REQUEST_PROTOCOL_VERSION ? "unsupported" : "unreachable"));
        }, timeoutMs);
        waiters.push({ id, resolve, reject, timer });
        socket.write(packet(id, body));
      });
    },
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new OpenRgbServerFailure("unreachable")), timeoutMs);
      socket.once("connect", () => { clearTimeout(timer); resolve(); });
      socket.once("error", () => { clearTimeout(timer); reject(new OpenRgbServerFailure("unreachable")); });
    });
    const version = Buffer.alloc(4);
    version.writeUInt32LE(CLIENT_PROTOCOL);
    const reply = await session.request(REQUEST_PROTOCOL_VERSION, version);
    if (reply.length < 4 || reply.readUInt32LE(0) < MIN_PROTOCOL) throw new OpenRgbServerFailure("unsupported");
    session.send(SET_CLIENT_NAME, Buffer.from("Elsewhere\0", "utf8"));
    return await work(session);
  } finally {
    socket.removeAllListeners("close");
    socket.destroy();
  }
}

export function listOpenRgbProfiles(options?: { port?: number; timeoutMs?: number }): Promise<string[]> {
  return withOpenRgbServer(async (session) => parseProfileList(await session.request(REQUEST_PROFILE_LIST)), options);
}

/**
 * Asks OpenRGB to load a saved profile by name. The server sends no reply to a load, so a
 * following profile-list round trip confirms the request was received and processed in order.
 * Returns false when the profile no longer exists, without sending anything.
 */
export function loadOpenRgbProfile(name: string, options?: { port?: number; timeoutMs?: number }): Promise<boolean> {
  return withOpenRgbServer(async (session) => {
    const names = parseProfileList(await session.request(REQUEST_PROFILE_LIST));
    if (!names.includes(name)) return false;
    session.send(REQUEST_LOAD_PROFILE, Buffer.from(`${name}\0`, "utf8"));
    await session.request(REQUEST_PROFILE_LIST);
    return true;
  }, options);
}
