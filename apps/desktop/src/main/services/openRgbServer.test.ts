import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { listOpenRgbProfiles, loadOpenRgbProfile, parseProfileList } from "./openRgbServer";

function packet(id: number, body: Buffer = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(16);
  header.write("ORGB", 0, "ascii");
  header.writeUInt32LE(id, 8);
  header.writeUInt32LE(body.length, 12);
  return Buffer.concat([header, body]);
}

function profileList(names: string[]): Buffer {
  const parts = names.map((name) => { const text = Buffer.from(`${name}\0`); const len = Buffer.alloc(2); len.writeUInt16LE(text.length); return Buffer.concat([len, text]); });
  const count = Buffer.alloc(2); count.writeUInt16LE(names.length);
  const body = Buffer.concat([count, ...parts]);
  const size = Buffer.alloc(4); size.writeUInt32LE(body.length + 4);
  return Buffer.concat([size, body]);
}

interface Fake { server: Server; port: number; received: Array<{ id: number; body: string }> }
let fake: Fake | null = null;

/** A small stand-in for OpenRGB's SDK server: answers the version and profile list, records loads. */
async function startFake(options: { protocol?: number | null; names?: string[]; noise?: boolean } = {}): Promise<Fake> {
  const received: Fake["received"] = [];
  const server = createServer((socket: Socket) => {
    let buffer = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 16) {
        const length = buffer.readUInt32LE(12);
        if (buffer.length < 16 + length) return;
        const id = buffer.readUInt32LE(8);
        const body = buffer.subarray(16, 16 + length);
        buffer = buffer.subarray(16 + length);
        received.push({ id, body: body.toString("utf8") });
        if (id === 40 && options.protocol !== null) { const v = Buffer.alloc(4); v.writeUInt32LE(options.protocol ?? 6); socket.write(packet(40, v)); }
        if (id === 150) {
          // Real servers push device updates at any time; split writes test the framing.
          const reply = Buffer.concat([options.noise ? packet(1150, Buffer.alloc(300, 7)) : Buffer.alloc(0), packet(150, profileList(options.names ?? ["Boot", "off", "warm orange"]))]);
          socket.write(reply.subarray(0, 10));
          setTimeout(() => socket.write(reply.subarray(10)), 5);
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  fake = { server, port: (server.address() as AddressInfo).port, received };
  return fake;
}

afterEach(async () => {
  await new Promise<void>((resolve) => (fake ? fake.server.close(() => resolve()) : resolve()));
  fake = null;
});

describe("OpenRGB SDK server client", () => {
  it("reads the saved profile names", async () => {
    const f = await startFake({ noise: true });
    expect(await listOpenRgbProfiles({ port: f.port })).toEqual(["Boot", "off", "warm orange"]);
    expect(f.received.map((p) => p.id)).toEqual([40, 50, 150]);
  });

  it("loads a profile by name and confirms with a round trip", async () => {
    const f = await startFake();
    expect(await loadOpenRgbProfile("warm orange", { port: f.port })).toBe(true);
    expect(f.received.map((p) => p.id)).toEqual([40, 50, 150, 152, 150]);
    expect(f.received[3]?.body).toBe("warm orange\0");
  });

  it("sends nothing for a profile OpenRGB no longer has", async () => {
    const f = await startFake({ names: ["Boot"] });
    expect(await loadOpenRgbProfile("off", { port: f.port })).toBe(false);
    expect(f.received.some((p) => p.id === 152)).toBe(false);
  });

  it("fails as unsupported when the server is too old to answer the version", async () => {
    const f = await startFake({ protocol: null });
    await expect(listOpenRgbProfiles({ port: f.port, timeoutMs: 200 })).rejects.toMatchObject({ kind: "unsupported" });
    const g = await startFake({ protocol: 1 });
    await expect(listOpenRgbProfiles({ port: g.port, timeoutMs: 200 })).rejects.toMatchObject({ kind: "unsupported" });
    await new Promise<void>((resolve) => g.server.close(() => resolve()));
    fake = f;
  });

  it("fails as unreachable when nothing listens", async () => {
    const f = await startFake();
    const port = f.port;
    await new Promise<void>((resolve) => f.server.close(() => resolve()));
    fake = null;
    await expect(listOpenRgbProfiles({ port, timeoutMs: 500 })).rejects.toMatchObject({ kind: "unreachable" });
  });

  it("rejects malformed profile lists", () => {
    expect(() => parseProfileList(Buffer.from([1, 2]))).toThrow();
    const truncated = profileList(["off"]).subarray(0, 9);
    expect(() => parseProfileList(truncated)).toThrow();
    expect(parseProfileList(profileList(["ok", "bad\u0001", "ok"]))).toEqual(["ok"]);
  });
});
