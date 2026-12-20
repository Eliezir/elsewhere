import type { DevPreviewCandidate, DevPreviewList, VmTarget } from "@vmc/shared";

export function projectIdentity(candidate: DevPreviewCandidate) {
  const { cwd, gitRef } = candidate;
  const name = cwd.split("/").filter(Boolean).at(-1) || "Electron";
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words.length > 1 ? words.slice(0, 2).map((word) => [...word][0]).join("") : [...(words[0] ?? "")].slice(0, 2).join("");
  const color = [...name].reduce((seed, c) => (seed * 31 + c.codePointAt(0)!) >>> 0, 0) % 4;
  const ref = gitRef.kind === "branch" ? gitRef.name : gitRef.kind === "detached" ? "Detached · " + gitRef.commit : "Branch unavailable";
  return { name, initials: initials.toUpperCase() || "DP", color, ref };
}

export function previewFor(result: DevPreviewList | undefined, target: VmTarget) {
  return result?.status === "ready" && result.target.host === target.host && result.target.user === target.user ? result : null;
}
