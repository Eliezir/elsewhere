import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

export interface Repo { name: string; /** Where the folder's own files are: the worktree, if it is one. */ root: string; main: string }

/** The repository a folder belongs to. A worktree's `.git` is a file that points at the main one. */
export async function repoOf(folder: string): Promise<Repo | null> {
  for (let root = resolve(folder); ; root = dirname(root)) {
    const link = await readFile(join(root, ".git"), "utf8").catch((error: NodeJS.ErrnoException) => (error.code === "EISDIR" ? "" : null));
    if (link !== null) {
      const main = /^gitdir: (.+)\/\.git\/worktrees\/[^/]+\s*$/.exec(link)?.[1] ?? root;
      return { name: basename(main), root, main };
    }
    if (dirname(root) === root) return null;
  }
}
