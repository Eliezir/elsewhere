import { Directory, File, Paths } from "expo-file-system";
import { pairStore } from "./pair";

const folder = new Directory(Paths.document, "project-icons");
const fileOf = (icon: string) => new File(folder, `${icon}.png`);

/** The file of an icon, once this phone has it. */
export function iconFile(icon: string): string | null {
  const file = fileOf(icon);
  return file.exists ? decodeURIComponent(file.uri.replace(/^file:\/\//, "")) : null;
}

/** Gets the icons this phone doesn't have yet. Without one, the project's first letter shows. */
export async function fetchIcons(icons: string[]): Promise<void> {
  const missing = [...new Set(icons)].filter((icon) => !fileOf(icon).exists);
  const pair = await pairStore.load();
  if (missing.length === 0 || !pair) return;
  folder.create({ intermediates: true, idempotent: true });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10_000);
  await Promise.allSettled(missing.map(async (icon) => {
    // Under another name until it is whole, so a cut connection doesn't leave half a picture.
    const part = await File.downloadFileAsync(`http://${pair.host}:${pair.port}/v1/icon/${icon}`, new File(folder, `${icon}.part`), { headers: { authorization: `Bearer ${pair.token}` }, idempotent: true, signal: abort.signal });
    if (!fileOf(icon).exists) await part.move(fileOf(icon));
  }));
  clearTimeout(timer);
}

export function forgetIcons(): void {
  if (folder.exists) folder.delete();
}
