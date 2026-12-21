import { ProjectDependencyRowsSchema, type ProjectDependencyScanInput, type ProjectDependencyScanResult } from "@vmc/shared";
import { getForwardConfig, getForwardRevision } from "./forwardLoop";
import { runSsh } from "./ssh";

/** This probe opens metadata-only descriptors. It never reads project file contents or follows symlinks. */
export const PROJECT_DEPENDENCY_PYTHON = String.raw`
import base64, json, os, re, stat, sys, time
from contextlib import ExitStack

LOCKFILES = ("package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb")
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC

class Skip(Exception):
    pass

def parts(path):
    return path.split("/")

def beneath(path, base):
    return path.startswith(base + "/")

def safe_child(value):
    return value not in ("", ".", "..")

def read_mount_table():
    with open("/proc/self/mountinfo", "r", encoding="utf-8", errors="surrogateescape") as mounts:
        raw = mounts.read(1_048_577)
    if not raw or len(raw) > 1_048_576:
        raise Skip("unsafe")
    return [re.sub(r"\\([0-7]{3})", lambda m: chr(int(m.group(1), 8)), line.split()[4]) for line in raw.splitlines()]

def bounded_walk(fd, root_device, entries, depth, deadline, seen):
    if depth > 32 or time.monotonic() >= deadline:
        raise Skip("limit")
    size = 0
    with os.scandir(fd) as children:
        for child in children:
            entries[0] -= 1
            if entries[0] < 0 or time.monotonic() >= deadline:
                raise Skip("limit")
            meta = child.stat(follow_symlinks=False)
            if meta.st_dev != root_device:
                raise Skip("unsafe")
            key = (meta.st_dev, meta.st_ino)
            if key in seen:
                continue
            seen.add(key)
            size += meta.st_blocks * 512
            if stat.S_ISDIR(meta.st_mode):
                sub = os.open(child.name, DIR_FLAGS, dir_fd=fd)
                try:
                    opened = os.fstat(sub)
                    if (opened.st_dev, opened.st_ino) != key:
                        raise Skip("changed")
                    size += bounded_walk(sub, root_device, entries, depth + 1, deadline, seen)
                finally:
                    os.close(sub)
    return size

def verify_owned(meta, kind, device):
    if meta.st_dev != device or meta.st_uid != os.getuid() or not kind(meta.st_mode):
        raise Skip("unsafe")

def candidate_path(home, path):
    absolute = home + path[1:] if path.startswith("~/") else path
    if not beneath(absolute, home) or not all(safe_child(p) for p in parts(absolute[1:])):
        raise Skip("outside-home")
    return absolute

def identity(meta):
    return (meta.st_dev, meta.st_ino, meta.st_mtime_ns, meta.st_ctime_ns)

def scan_project(home, path, mounts, deadline, entry_limit):
    row = {"path": path}
    try:
        if time.monotonic() >= deadline:
            raise Skip("limit")
        absolute = candidate_path(home, path)
        dependency = absolute + "/node_modules"
        if any(beneath(m, home) and (m == dependency or beneath(m, dependency) or beneath(dependency, m)) for m in mounts):
            raise Skip("unsafe")
        with ExitStack() as stack:
            def open_dir(name, parent=None):
                fd = os.open(name, DIR_FLAGS, dir_fd=parent)
                stack.callback(os.close, fd)
                return fd
            home_fd = open_dir(home)
            home_meta = os.fstat(home_fd)
            device = home_meta.st_dev
            verify_owned(home_meta, stat.S_ISDIR, device)
            fd = home_fd
            project_chain = []
            for part in parts(absolute[len(home) + 1:]):
                parent = fd
                try:
                    fd = open_dir(part, parent)
                except FileNotFoundError:
                    raise Skip("missing-project")
                meta = os.fstat(fd)
                verify_owned(meta, stat.S_ISDIR, device)
                project_chain.append((parent, part, meta))
            try:
                package = os.stat("package.json", dir_fd=fd, follow_symlinks=False)
            except FileNotFoundError:
                raise Skip("not-package")
            verify_owned(package, stat.S_ISREG, device)
            if package.st_size == 0:
                raise Skip("not-package")
            locks = []
            for lock in LOCKFILES:
                try:
                    meta = os.stat(lock, dir_fd=fd, follow_symlinks=False)
                except FileNotFoundError:
                    continue
                verify_owned(meta, stat.S_ISREG, device)
                if meta.st_size > 0:
                    locks.append(lock)
            try:
                dep = open_dir("node_modules", fd)
            except FileNotFoundError:
                return dict(row, state="missing")
            before = os.fstat(dep)
            verify_owned(before, stat.S_ISDIR, device)
            size = before.st_blocks * 512 + bounded_walk(dep, device, [entry_limit], 0, deadline, {(before.st_dev, before.st_ino)})
            validate = os.stat("node_modules", dir_fd=fd, follow_symlinks=False)
            for parent, part, old in project_chain:
                new = os.stat(part, dir_fd=parent, follow_symlinks=False)
                if (new.st_dev, new.st_ino) != (old.st_dev, old.st_ino):
                    raise Skip("changed")
            if identity(before) != identity(validate):
                raise Skip("changed")
            return dict(row, state="measured", bytes=size, modifiedAtMs=before.st_mtime_ns // 1_000_000, lockfiles=locks)
    except Skip as error:
        return dict(row, state="skipped", reason=str(error))
    except OSError:
        return dict(row, state="skipped", reason="unsafe")

def scan_projects(home, roots, mounts, seconds=5, entry_limit=80_000):
    deadline = time.monotonic() + seconds
    return [scan_project(home, path, mounts, deadline, entry_limit) for path in roots]

if __name__ == "__main__":
    home = os.environ.get("HOME", "")
    if not home.startswith("/home/") or os.path.realpath(home) != home or not all(safe_child(p) for p in parts(home[1:])):
        sys.exit(2)
    roots = json.loads(base64.b64decode(sys.argv[1], validate=True))
    print(json.dumps(scan_projects(home, roots, read_mount_table()), ensure_ascii=True))
`;

export function projectDependencyScript(roots: string[]): string {
  const args = Buffer.from(JSON.stringify(roots), "utf8").toString("base64");
  return `if ! grep -qi microsoft /proc/sys/kernel/osrelease || [ "$(findmnt -rn -o FSTYPE -T "$HOME")" != ext4 ]; then exit 2; fi
timeout 8s python3 -I - '${args}' <<'ELSEWHERE_DEPENDENCY_INVENTORY'
${PROJECT_DEPENDENCY_PYTHON}
ELSEWHERE_DEPENDENCY_INVENTORY
`;
}

export function interpretProjectDependencyRows(output: string, roots: string[]): ProjectDependencyScanResult {
  const unavailable = { status: "unavailable", message: "The WSL host did not return a complete project check." } as const;
  try {
    const result = ProjectDependencyRowsSchema.safeParse(JSON.parse(output));
    if (!result.success || result.data.length !== roots.length || result.data.some((row, i) => row.path !== roots[i])) return unavailable;
    return { status: "ready", rows: result.data };
  } catch {
    return unavailable;
  }
}

let scanning = false;

export async function scanProjectDependencies(input: ProjectDependencyScanInput): Promise<ProjectDependencyScanResult> {
  const revision = getForwardRevision();
  const isCurrent = () => {
    const config = getForwardConfig();
    return getForwardRevision() === revision && config.kind === "pc" && config.profileId === input.profileId &&
      config.target?.host === input.target.host && config.target.user === input.target.user;
  };
  if (!isCurrent()) return { status: "unavailable", message: "Select this Windows/WSL host, then scan again." };
  if (scanning) return { status: "unavailable", message: "A project check is already running. Try again shortly." };
  scanning = true;
  try {
    const result = await runSsh(input.target, projectDependencyScript(input.roots), {
      strictHostKey: true, timeout: 16_000, maxOutputBytes: 16_384,
    });
    if (!isCurrent()) return { status: "unavailable", message: "The selected host changed. Scan again." };
    if (result.code !== 0) return { status: "unavailable", message: "Project check unavailable. Verify SSH and a standard ext4 WSL home with Python 3." };
    return interpretProjectDependencyRows(result.stdout, input.roots);
  } finally {
    scanning = false;
  }
}
