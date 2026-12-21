import { NpmMaintenanceProbeSchema, type NpmMaintenanceInput, type NpmMaintenanceProbe, type NpmMaintenanceResult } from "@vmc/shared";
import { getForwardConfig, getForwardRevision } from "./forwardLoop";
import { runSsh } from "./ssh";

export const NPM_MAINTENANCE_PYTHON = String.raw`
import errno, fcntl, grp, hashlib, json, os, pwd, re, signal, stat, subprocess, sys, time

class Blocked(Exception):
    pass

def read_bounded(path, limit, binary=False):
    with open(path, "rb") as file:
        raw = file.read(limit + 1)
    if len(raw) > limit:
        raise Blocked("inspection")
    return raw if binary else raw.decode("utf-8", "surrogateescape")

def cache_paths():
    home = pwd.getpwuid(os.getuid()).pw_dir
    if not home.startswith("/home/") or os.path.realpath(home) != home or os.environ.get("HOME") != home:
        raise Blocked("unsafe")
    cache = home + "/.npm"
    candidate = cache + "/_cacache"
    paths = read_bounded("/proc/self/mountinfo", 1_048_576)
    if not paths:
        raise Blocked("inspection")
    for line in paths.splitlines():
        mount = re.sub(r"\\([0-7]{3})", lambda m: chr(int(m.group(1), 8)), line.split()[4])
        if mount == cache or mount.startswith(cache + "/"):
            raise Blocked("unsafe")
    return home, cache, candidate

def npm_binary():
    node = "/usr/bin/node"
    npm_link = "/usr/bin/npm"
    npm = os.path.realpath(npm_link)
    if (os.path.realpath(node) != node or npm not in ("/usr/share/nodejs/npm/bin/npm-cli.js", "/usr/lib/node_modules/npm/bin/npm-cli.js") or
        not os.path.exists(node) or not os.path.exists(npm) or os.lstat(npm_link).st_uid != 0):
        raise Blocked("unsupported")
    stamps = []
    checked = set()
    for leaf in (node, npm):
        p = leaf
        while p != "/":
            if p not in checked:
                meta = os.lstat(p)
                if meta.st_uid != 0 or meta.st_mode & 0o022 or (p == leaf and not stat.S_ISREG(meta.st_mode)) or (p != leaf and not stat.S_ISDIR(meta.st_mode)):
                    raise Blocked("unsupported")
                stamps.append((p, identity(meta, stable=True)))
                checked.add(p)
            p = os.path.dirname(p)
    if not os.access(node, os.X_OK) or not os.access(npm, os.R_OK):
        raise Blocked("unsupported")
    return node, npm, stamps

def identity(meta, stable=False):
    value = (meta.st_dev, meta.st_ino, meta.st_uid, meta.st_mode)
    return value + (meta.st_ctime_ns, meta.st_mtime_ns) if stable else value

_PRIVATE_GID = []

def private_group_id():
    # In a user-private group (same name as the user, no other members), group-write
    # grants nobody else access. Ubuntu's umask 002 creates files like that.
    if not _PRIVATE_GID:
        try:
            user = pwd.getpwuid(os.getuid())
            group = grp.getgrgid(user.pw_gid)
            _PRIVATE_GID.append(user.pw_gid if group.gr_name == user.pw_name and not group.gr_mem else None)
        except (KeyError, OSError):
            _PRIVATE_GID.append(None)
    return _PRIVATE_GID[0]

def unsafe_mode(meta, private_gid=None):
    if meta.st_mode & 0o002:
        return True
    if not meta.st_mode & 0o020:
        return False
    return meta.st_gid != (private_group_id() if private_gid is None else private_gid)

def owned_dir(path, device=None, parent=None):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent)
    except OSError as error:
        if error.errno in (errno.ELOOP, errno.ENOTDIR):
            raise Blocked("unsafe")
        raise
    meta = os.fstat(fd)
    if meta.st_uid != os.getuid() or (device is not None and meta.st_dev != device) or unsafe_mode(meta):
        os.close(fd)
        raise Blocked("unsafe")
    return fd, meta

def measure(root_fd, device, *, max_entries=250_000, max_seconds=12):
    seen = set()
    deadline = time.monotonic() + max_seconds
    remaining = max_entries

    def walk(fd, depth):
        nonlocal remaining
        if depth > 32 or time.monotonic() >= deadline:
            raise Blocked("limit")
        count = 0
        with os.scandir(fd) as rows:
            for row in rows:
                remaining -= 1
                if remaining < 0 or time.monotonic() >= deadline:
                    raise Blocked("limit")
                meta = row.stat(follow_symlinks=False)
                if (meta.st_dev != device or meta.st_uid != os.getuid() or
                    unsafe_mode(meta) or not (stat.S_ISREG(meta.st_mode) or stat.S_ISDIR(meta.st_mode))):
                    raise Blocked("unsafe")
                key = (meta.st_dev, meta.st_ino)
                if key in seen:
                    continue
                seen.add(key)
                count += meta.st_blocks * 512
                if stat.S_ISDIR(meta.st_mode):
                    sub, stamp = owned_dir(row.name, device=device, parent=fd)
                    try:
                        if identity(meta) != identity(stamp):
                            raise Blocked("changed")
                        count += walk(sub, depth + 1)
                    finally:
                        os.close(sub)
        return count
    return os.fstat(root_fd).st_blocks * 512 + walk(root_fd, 0)

def activity(cache, proc="/proc", *, deadline_seconds=4):
    # Positive checks only. A quiet sample does not exclude future work or other writers.
    limit = time.monotonic() + deadline_seconds
    fds_left = 12_000
    pids_left = 8_192
    with os.scandir(proc) as rows:
        for row in rows:
            pids_left -= 1
            if pids_left < 0 or time.monotonic() >= limit:
                raise Blocked("inspection")
            if not row.name.isascii() or not row.name.isdecimal() or row.name == str(os.getpid()):
                continue
            try:
                if row.stat(follow_symlinks=False).st_uid != os.getuid():
                    continue
                argv = read_bounded(row.path + "/cmdline", 1_048_576, True).split(b"\0")
                # npm may set its process title to "npm install" instead of preserving argv.
                names = [os.path.basename(arg.decode("utf-8", "surrogateescape")).lower() for arg in argv[:4]]
                if any(re.match(r"^(npm|npx|pnpm|yarn|node-gyp|corepack)(?:[ ._-]|$)", name) for name in names):
                    raise Blocked("activity")
                with os.scandir(row.path + "/fd") as descriptors:
                    for item in descriptors:
                        fds_left -= 1
                        if fds_left < 0 or time.monotonic() >= limit:
                            raise Blocked("inspection")
                        try:
                            target = os.readlink(item.path)
                        except FileNotFoundError:
                            continue
                        if target == cache or target.startswith(cache + "/"):
                            raise Blocked("activity")
            except (FileNotFoundError, ProcessLookupError):
                continue
            except PermissionError:
                raise Blocked("inspection")

def run_verify(node, npm, cache, home):
    env = {"HOME": home, "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "NO_UPDATE_NOTIFIER": "1"}
    child = subprocess.Popen([node, npm, "--cache", cache, "--userconfig", "/dev/null",
        "--globalconfig", "/dev/null", "--logs-max", "0", "--no-update-notifier",
        "--ignore-scripts", "--offline", "--no-audit", "--no-fund", "cache", "verify"],
        cwd="/", env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        return child.wait(timeout=105) == 0
    except subprocess.TimeoutExpired:
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        try:
            child.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
        return False

def inspect_paths(home, cache, candidate, *, measure_bytes=True):
    parent, parent_meta = owned_dir(cache, device=os.stat(home).st_dev)
    try:
        fd, dir_meta = owned_dir("_cacache", device=parent_meta.st_dev, parent=parent)
        try:
            total = measure(fd, dir_meta.st_dev) if measure_bytes else 0
            if (identity(parent_meta, True) != identity(os.stat(cache, follow_symlinks=False), True) or
                identity(dir_meta, True) != identity(os.stat("_cacache", dir_fd=parent, follow_symlinks=False), True) or
                identity(dir_meta, True) != identity(os.stat(candidate, follow_symlinks=False), True)):
                raise Blocked("changed")
            return total, (identity(parent_meta, True), identity(dir_meta, True))
        finally:
            os.close(fd)
    finally:
        os.close(parent)

def maintain(mode, expect, *, paths_fn=cache_paths, probe_tool=npm_binary, inspect=inspect_paths, busy_check=activity, execute=run_verify):
    started = False
    guard = None
    try:
        home, cache, candidate = paths_fn()
        node, npm, tool = probe_tool()
        # Serializes Elsewhere maintenance only. Other tools do not honor this lock.
        guard, guard_meta = owned_dir(cache, device=os.stat(home).st_dev)
        try:
            fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            if error.errno in (errno.EAGAIN, errno.EACCES):
                raise Blocked("busy")
            raise
        busy_check(cache)
        before, stamps = inspect(home, cache, candidate)
        if before == 0:
            raise Blocked("empty")
        payload = (identity(guard_meta, True), stamps, tool, before)
        fingerprint = hashlib.sha256(json.dumps(payload, separators=(",", ":")).encode()).hexdigest()
        if mode == "prepare":
            return {"status": "ready", "bytes": before, "fingerprint": fingerprint}
        if expect != fingerprint:
            raise Blocked("changed")
        # Pins the same reviewed cache up to native launch, not concurrent users.
        if paths_fn() != (home, cache, candidate) or probe_tool() != (node, npm, tool):
            raise Blocked("changed")
        busy_check(cache)
        if inspect(home, cache, candidate, measure_bytes=False)[1] != stamps:
            raise Blocked("changed")
        started = True
        if not execute(node, npm, cache, home):
            return {"status": "unverified"}
        try:
            after, after_stamps = inspect(home, cache, candidate)
            if tuple(s[:4] for s in after_stamps) != tuple(s[:4] for s in stamps):
                return {"status": "completed-unmeasured"}
            return {"status": "verified", "remainingBytes": after}
        except (Blocked, OSError):
            return {"status": "completed-unmeasured"}
    except Blocked as error:
        return {"status": "unverified"} if started else {"status": "blocked", "reason": str(error)}
    except FileNotFoundError:
        return {"status": "unverified"} if started else {"status": "blocked", "reason": "empty"}
    except (OSError, ValueError, IndexError, KeyError):
        return {"status": "unverified"} if started else {"status": "blocked", "reason": "inspection"}
    finally:
        if guard is not None:
            os.close(guard)

if __name__ == "__main__":
    mode = sys.argv[1]
    expect = sys.argv[2]
    if mode not in ("prepare", "apply"):
        sys.exit(2)
    print(json.dumps(maintain(mode, expect), separators=(",", ":")))
`;

export function npmMaintenanceScript(mode: "prepare" | "apply", fingerprint = ""): string {
  if (mode !== "prepare" && (mode !== "apply" || !/^[a-f0-9]{64}$/.test(fingerprint))) throw new Error("Invalid cache plan");
  const expected = mode === "apply" ? fingerprint : "";
  // Values are an enum and a validated fixed-width digest. No path or arbitrary argv is passed over SSH.
  return `PATH=/usr/bin:/bin; export PATH
if ! grep -qi microsoft /proc/sys/kernel/osrelease || [ "$(findmnt -rn -o FSTYPE -T "$HOME")" != ext4 ]; then
  printf '%s\\n' '{"status":"blocked","reason":"unsupported"}'
  exit 0
fi
timeout -k 2s ${mode === "apply" ? 145 : 30}s /usr/bin/python3 -I - '${mode}' '${expected}' <<'ELSEWHERE_NPM_VERIFY'
${NPM_MAINTENANCE_PYTHON}
ELSEWHERE_NPM_VERIFY
`;
}

interface MaintenanceContext {
  current: () => boolean;
  confirm: (bytes: number) => Promise<boolean>;
  now: () => number;
  probe: (mode: "prepare" | "apply", fingerprint?: string) => Promise<NpmMaintenanceProbe | null>;
}

const CONSENT_MS = 2 * 60 * 1_000;

export async function runNpmMaintenance(context: MaintenanceContext): Promise<NpmMaintenanceResult> {
  if (!context.current()) return { status: "blocked", reason: "changed" };
  let prepared: NpmMaintenanceProbe | null;
  try { prepared = await context.probe("prepare"); } catch { return { status: "unavailable" }; }
  if (!context.current()) return { status: "blocked", reason: "changed" };
  if (prepared?.status === "blocked") return prepared;
  if (prepared?.status !== "ready" || prepared.bytes <= 0) return { status: "unavailable" };

  const end = context.now() + CONSENT_MS;
  let consent: boolean;
  try { consent = await context.confirm(prepared.bytes); } catch { return { status: "cancelled" }; }
  if (!consent) return { status: "cancelled" };
  if (!context.current()) return { status: "blocked", reason: "changed" };
  if (context.now() >= end) return { status: "blocked", reason: "expired" };

  let result: NpmMaintenanceProbe | null;
  try { result = await context.probe("apply", prepared.fingerprint); } catch { return { status: "unverified" }; }
  if (!context.current()) return { status: "unverified" };
  if (result?.status === "blocked" || result?.status === "completed-unmeasured" || result?.status === "unverified") return result;
  if (result?.status === "verified") return { ...result, beforeBytes: prepared.bytes };
  return { status: "unverified" };
}

export function npmMaintenanceEnabled(): boolean {
  return process.env.ELSEWHERE_ENABLE_NPM_MAINTENANCE === "1";
}

let running = false;

export async function confirmAndMaintainNpm(
  request: NpmMaintenanceInput,
  authorized: () => boolean,
  confirm: (bytes: number) => Promise<boolean>,
): Promise<NpmMaintenanceResult> {
  if (!npmMaintenanceEnabled()) return { status: "blocked", reason: "disabled" };
  if (running) return { status: "blocked", reason: "busy" };
  const revision = getForwardRevision();
  const current = () => {
    const config = getForwardConfig();
    return authorized() && getForwardRevision() === revision && config.kind === "pc" && config.profileId === request.profileId &&
      config.target?.host === request.target.host && config.target.user === request.target.user;
  };
  running = true;
  try {
    return await runNpmMaintenance({
      current, confirm, now: () => performance.now(),
      probe: async (mode, fingerprint) => {
        const result = await runSsh(request.target, npmMaintenanceScript(mode, fingerprint), {
          strictHostKey: true, timeout: mode === "apply" ? 155_000 : 40_000, maxOutputBytes: 4_096,
        });
        if (result.code !== 0) return null;
        try {
          const parsed = NpmMaintenanceProbeSchema.safeParse(JSON.parse(result.stdout));
          return parsed.success ? parsed.data : null;
        } catch {
          return null;
        }
      },
    });
  } finally {
    running = false;
  }
}
