import type { NewVersion } from "@vmc/shared";

export const RELEASES = "Eliezir/elsewhere";

const partsOf = (version: string) => /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(version)?.slice(1).map(Number) ?? null;

export function isNewer(version: string, than: string): boolean {
  const [a, b] = [partsOf(version), partsOf(than)];
  if (!a || !b) return false;
  const at = a.findIndex((part, i) => part !== b[i]);
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0);
}

/** The installer this computer needs, by the names the release workflow gives them. */
export function installerName(version: string, platform: string, arch: string): string | null {
  if (platform === "darwin") return `Elsewhere-${version}-${arch === "arm64" ? "arm64" : "x64"}.dmg`;
  return platform === "win32" ? `Elsewhere-${version}-x64.exe` : null;
}

const isReady = (asset: { name?: unknown; state?: unknown } | null, name: string) => asset?.name === name && asset.state === "uploaded";

/** Looks for a newer release and says so once for each. It never downloads or installs anything. */
export function createVersionCheck({ current, installer, load, told, tell }: { current: () => string; installer: (version: string) => string | null; load: () => Promise<unknown>; told: () => Promise<string>; tell: (version: string, current: string) => Promise<void> }) {
  let found: NewVersion | null = null;
  return {
    found: () => found,
    async look(): Promise<void> {
      // A build made outside a release.
      if (current() === "0.0.0") return;
      const release = (await load()) as { tag_name?: unknown; assets?: unknown } | null;
      const tag = typeof release?.tag_name === "string" ? release.tag_name : "";
      if (!isNewer(tag, current())) return;
      const version = tag.replace(/^v/, "");
      const name = installer(version);
      const ready = name !== null && Array.isArray(release?.assets) && release.assets.some((asset) => isReady(asset, name));
      // Built here, so the answer can't choose what opens.
      const releases = `https://github.com/${RELEASES}/releases`;
      found = { version, url: `${releases}/tag/${tag}`, download: ready ? `${releases}/download/${tag}/${name}` : null };
      if ((await told()).trim() !== version) await tell(version, current());
    },
  };
}
