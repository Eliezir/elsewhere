import type { NewVersion } from "@vmc/shared";

export const RELEASES = "Eliezir/elsewhere";

const partsOf = (version: string) => /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(version)?.slice(1).map(Number) ?? null;

export function isNewer(version: string, than: string): boolean {
  const [a, b] = [partsOf(version), partsOf(than)];
  if (!a || !b) return false;
  const at = a.findIndex((part, i) => part !== b[i]);
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0);
}

/** Looks for a newer release and says so once for each. It never downloads or installs anything. */
export function createVersionCheck({ current, load, told, tell }: { current: () => string; load: () => Promise<unknown>; told: () => Promise<string>; tell: (version: string, current: string) => Promise<void> }) {
  let found: NewVersion | null = null;
  return {
    found: () => found,
    async look(): Promise<void> {
      // A build made outside a release.
      if (current() === "0.0.0") return;
      const release = (await load()) as { tag_name?: unknown } | null;
      const tag = typeof release?.tag_name === "string" ? release.tag_name : "";
      if (!isNewer(tag, current())) return;
      const version = tag.replace(/^v/, "");
      // Built here, so the answer can't choose which page opens.
      found = { version, url: `https://github.com/${RELEASES}/releases/tag/${tag}` };
      if ((await told()).trim() !== version) await tell(version, current());
    },
  };
}
