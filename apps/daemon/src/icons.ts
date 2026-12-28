import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { findProjectIcon, iconFiles } from "../../desktop/src/main/services/projectIconSearch";
import type { Repo } from "./repo";

const KEEP_MS = 10 * 60_000;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const found = new Map<string, { at: number; icon: string | null }>();
/** The only pictures a phone can ask for. It sends one of these names, never a path. */
const pictures = new Map<string, Buffer>();

/** PNG only: the phone can't draw SVG in a notification, so a PNG further down the list wins. */
async function load(root: string): Promise<string | null> {
  const path = await findProjectIcon(root, { ...iconFiles, readSvg: async () => "", rasterize: (file) => file });
  const picture = path ? await readFile(path) : null;
  if (!picture?.subarray(0, PNG.length).equals(PNG)) return null;
  const name = createHash("sha256").update(picture).digest("hex").slice(0, 16);
  pictures.set(name, picture);
  return name;
}

/** The name of a project's picture, looked for in the worktree first. */
export async function iconOf({ root, main }: Repo): Promise<string | null> {
  const known = found.get(root);
  if (known && Date.now() - known.at < KEEP_MS) return known.icon;
  const icon = (await load(root).catch(() => null)) ?? (main === root ? null : await load(main).catch(() => null));
  found.set(root, { at: Date.now(), icon });
  return icon;
}

export const picture = (name: string): Buffer | null => pictures.get(name) ?? null;
