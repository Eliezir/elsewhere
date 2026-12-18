import { randomUUID } from "node:crypto";
import { mkdir, open, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  PcModeSelectionRecordSchema, PcOperatingModeSchema, type PcModeSelection,
} from "@vmc/shared";

const RECORD_NAME = "work-mode-v1.json";
const MAX_RECORD_BYTES = 1024;

export async function readBoundedModeRecord(userData: string): Promise<string | null> {
  try {
    const handle = await open(join(userData, RECORD_NAME), "r");
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_RECORD_BYTES) throw new Error("Invalid mode record");
      const buffer = Buffer.alloc(MAX_RECORD_BYTES + 1);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
      if (bytesRead > MAX_RECORD_BYTES) throw new Error("Mode record too large");
      return buffer.toString("utf8", 0, bytesRead);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

/** Windows-user-local authority for explicit mode selection. Not an idle or power controller. */
export function createPcModeSelectionStore(platform: string, userData: string, now = Date.now) {
  let queue: Promise<unknown> = Promise.resolve();
  const supported = platform === "win32";
  const withinQueue = <T>(action: () => Promise<T>): Promise<T> => {
    const next = queue.then(action);
    queue = next.catch(() => undefined);
    return next;
  };

  function get(): Promise<PcModeSelection> {
    if (!supported) return Promise.resolve({ status: "unsupported" });
    return withinQueue(async () => {
      try {
        const text = await readBoundedModeRecord(userData);
        if (text === null) return { status: "ready", record: null };
        const record = PcModeSelectionRecordSchema.parse(JSON.parse(text));
        return { status: "ready", record };
      } catch {
        return { status: "unavailable", reason: "read" };
      }
    });
  }

  function set(input: unknown): Promise<PcModeSelection> {
    if (!supported) return Promise.resolve({ status: "unsupported" });
    const mode = PcOperatingModeSchema.safeParse(input);
    if (!mode.success) return Promise.resolve({ status: "unavailable", reason: "invalid-selection" });
    return withinQueue(async () => {
      const temp = join(userData, `.${RECORD_NAME}-${randomUUID()}.tmp`);
      let created = false;
      try {
        const record = PcModeSelectionRecordSchema.parse({ version: 1, source: "local-user-selection", mode: mode.data, selectedAtMs: now() });
        await mkdir(userData, { recursive: true });
        const handle = await open(temp, "wx", 0o600);
        created = true;
        try {
          await handle.writeFile(JSON.stringify(record) + "\n");
          await handle.sync();
        } finally {
          await handle.close();
        }
        // Publish only after the full new record is available. A failed publish is not success.
        await rename(temp, join(userData, RECORD_NAME));
        created = false;
        return { status: "ready", record };
      } catch {
        return { status: "unavailable", reason: "write" };
      } finally {
        if (created) await unlink(temp).catch(() => undefined);
      }
    });
  }

  return { get, set };
}
