const REPO = "Eliezir/elsewhere";
export const RELEASES = `https://api.github.com/repos/${REPO}/releases?per_page=12`;

export interface Apk { version: string; url: string }

const partsOf = (version: string) => version.split(".").map(Number);
function isNewer(version: string, than: string): boolean {
  const [a, b] = [partsOf(version), partsOf(than)];
  const at = a.findIndex((part, i) => part !== b[i]);
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0);
}

interface Release { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown }

/** The newest Android app among the releases, if it's newer than this one. The app has its own versions, so not every release brings one. */
export function newestApk(releases: unknown, current: string): Apk | null {
  if (!Array.isArray(releases) || !/^\d+\.\d+\.\d+$/.test(current)) return null;
  let best: Apk | null = null;
  for (const release of releases as (Release | null)[]) {
    const tag = release?.tag_name;
    if (typeof tag !== "string" || !/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(tag) || release?.draft || release?.prerelease || !Array.isArray(release?.assets)) continue;
    for (const asset of release.assets as ({ name?: unknown; state?: unknown } | null)[]) {
      const version = asset?.state === "uploaded" ? /^Elsewhere-Android-(\d{1,6}\.\d{1,6}\.\d{1,6})\.apk$/.exec(String(asset.name))?.[1] : undefined;
      // Built here, so the answer can't choose what opens.
      if (version && isNewer(version, best?.version ?? current)) best = { version, url: `https://github.com/${REPO}/releases/download/${tag}/Elsewhere-Android-${version}.apk` };
    }
  }
  return best;
}
