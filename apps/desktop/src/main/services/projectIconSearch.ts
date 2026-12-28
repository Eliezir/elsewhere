import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";

const NAMES = ["icon", "logo", "app-icon", "favicon"] as const;
const EXTENSIONS = ["png", "svg"] as const;
const ICON_DIRS = ["", "resources", "build", "assets", "public", "static", ".github", "docs", "images", "src/assets"] as const;
const APP_ICON_PATHS = ["src-tauri/icons/icon.png", "resources/icon.png", "build/icon.png", "public/icon.png", "public/logo.svg", "public/logo.png", "public/favicon.svg", "public/favicon.png",
  "src/assets/icon.png", "src/assets/logo.png", "src/assets/images/icon.png", "src/assets/images/logo.png"] as const;
/** Where a repository without an `apps` folder keeps its app. */
const APP_DIRS = ["frontend", "desktop", "web", "client", "app"] as const;
const MAX_SVG_BYTES = 512 * 1024;
/** App icons of 1024 pixels are often over 512 KB. */
const MAX_PNG_BYTES = 4 * 1024 * 1024;

export function candidatePaths(appDirs: readonly string[]): string[] {
  const named = (dir: string, names: readonly string[]) =>
    names.flatMap((name) => EXTENSIONS.map((extension) => (dir === "" ? `${name}.${extension}` : `${dir}/${name}.${extension}`)));

  const root = named("", NAMES.slice(0, 3));
  const apps = [...appDirs.map((app) => `apps/${app}`), ...APP_DIRS].flatMap((app) => APP_ICON_PATHS.map((path) => `${app}/${path}`));
  const folders = ICON_DIRS.filter((dir) => dir !== "").flatMap((dir) => named(dir, NAMES));
  return [...root, ...apps, ...folders];
}

export interface IconDeps {
  listApps: (root: string) => Promise<string[]>;
  fileSize: (path: string) => Promise<number | null>;
  readSvg: (path: string) => Promise<string>;
  rasterize: (path: string) => string | null;
}

export async function findProjectIcon(root: string, deps: IconDeps): Promise<string | null> {
  const appDirs = await deps.listApps(root);
  for (const relative of candidatePaths(appDirs)) {
    const path = join(root, relative);
    const size = await deps.fileSize(path);
    if (size === null || size === 0 || size > (relative.endsWith(".svg") ? MAX_SVG_BYTES : MAX_PNG_BYTES)) continue;
    if (relative.endsWith(".svg")) {
      const text = await deps.readSvg(path);
      if (text.includes("<svg")) return `data:image/svg+xml;base64,${Buffer.from(text).toString("base64")}`;
      continue;
    }
    const raster = deps.rasterize(path);
    if (raster) return raster;
  }
  return null;
}

/** Shared with the phone server, which has no Electron to draw pictures with. */
export const iconFiles: Pick<IconDeps, "listApps" | "fileSize"> = {
  listApps: async (root) => {
    try {
      const entries = await readdir(join(root, "apps"), { withFileTypes: true });
      return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    } catch {
      return [];
    }
  },
  fileSize: async (path) => {
    try {
      const info = await stat(path);
      return info.isFile() ? info.size : null;
    } catch {
      return null;
    }
  },
};
