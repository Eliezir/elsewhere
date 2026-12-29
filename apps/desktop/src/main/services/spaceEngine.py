# Finds and clears rebuildable files and old projects in this user's home folder.
# Runs on macOS and Linux with Python 3.9+. "scan" only reads. "clean" checks every item again first.
import base64, hashlib, json, os, re, shutil, stat, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

MAC = sys.platform == "darwin"
HOME = os.path.realpath(os.path.expanduser("~"))
UID = os.getuid()
DAY = 86400
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
ENV.update(LC_ALL="C", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0", GIT_SSH_COMMAND="ssh -oBatchMode=yes -oConnectTimeout=8")

DEPS = ("node_modules", ".venv", "venv")
BUILDS = ("target", ".next", ".nuxt", ".turbo", ".svelte-kit", ".parcel-cache")
LOCKFILES = {"package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"}
PY_MANIFESTS = {"pyproject.toml", "uv.lock", "poetry.lock", "Pipfile", "setup.py", "environment.yml"}
# Hidden folders at the top of home hold app data, apart from the ones where agents keep checkouts.
HIDDEN_ROOTS = {".t3", ".codex", ".cursor", ".superset"}
AGENT_CHECKOUTS = {"worktrees", "scratch"}
# macOS asks for permission before an app reads these, and they are not where code lives.
SKIP_TOP = {"Library", "Pictures", "Music", "Movies", "Desktop", "Documents", "Downloads", "Public", "Applications", "snap", "go"}
# Left out of the "can't be restored" list, so that a .env stands out. They still count as changes.
NOISE = {"node_modules", ".vite", ".next", ".nuxt", ".turbo", ".svelte-kit", ".parcel-cache", ".cache", "__pycache__", ".pytest_cache", ".DS_Store", ".eslintcache"}
MAX_DEPTH = 9
MAX_DIRS = 200000

INSTALLS = r"(install|i|ci|add|update|up|upgrade|exec|x|dlx|dedupe|rebuild|cache|store|pack|publish|prune)( |$)"
CACHES = [
    # id, label, paths, busy command, can be a routine
    ("npm", "npm downloads", ["~/.npm/_cacache"], r"(^|/)npm(-cli\.js)? " + INSTALLS.replace("|exec|x|dlx", ""), True),
    ("npx", "npx packages", ["~/.npm/_npx"], r"(^|/)npx( |$)|npx-cli\.js", True),
    ("pip", "pip downloads", ["~/Library/Caches/pip" if MAC else "~/.cache/pip"], r"(^|/)pip3?( |$)|-m pip( |$)", True),
    ("nodeGyp", "node-gyp headers", ["~/Library/Caches/node-gyp" if MAC else "~/.cache/node-gyp"], r"node-gyp", True),
    ("bun", "Bun downloads", ["~/.bun/install/cache"], r"(^|/)bunx?( |$)", True),
    ("yarn", "Yarn downloads", ["~/Library/Caches/Yarn" if MAC else "~/.cache/yarn"], r"(^|/)yarn", True),
    ("electron", "Electron downloads", ["~/Library/Caches/electron", "~/Library/Caches/electron-builder"] if MAC else ["~/.cache/electron", "~/.cache/electron-builder"], r"electron-builder|electron/install\.js", True),
    ("cargo", "Cargo downloads", ["~/.cargo/registry/cache", "~/.cargo/registry/src"], r"(^|/)(cargo|rustc|rust-analyzer)( |$)", True),
    ("homebrew", "Homebrew downloads", ["~/Library/Caches/Homebrew"], r"(^|/)brew( |\.)", True),
    # Projects share files with these two, so clearing them often costs more later than it frees now.
    ("pnpm", "pnpm store", ["~/Library/pnpm/store" if MAC else "~/.local/share/pnpm/store"], r"(^|/)pnpm(\.c?js)? " + INSTALLS, False),
    ("uv", "uv downloads", ["~/.cache/uv"], r"(^|/)uvx?( |$)", False),
    ("playwright", "Playwright browsers", ["~/Library/Caches/ms-playwright" if MAC else "~/.cache/ms-playwright"], r"playwright", False),
]


def run(args, timeout=60, data=None, cwd=None):
    try:
        done = subprocess.run(args, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout, env=ENV, cwd=cwd)
        return done.returncode, done.stdout.decode("utf-8", "surrogateescape"), done.stderr.decode("utf-8", "replace")
    except (OSError, subprocess.TimeoutExpired):
        return None, "", ""


def git(path, *args, timeout=60, data=None):
    return run(["git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-C", path, *args], timeout, data)


def z(text):
    return [part for part in text.split("\0") if part]


def expand(path):
    return HOME + path[1:]


def tilde(path):
    return "~" + path[len(HOME):] if path == HOME or path.startswith(HOME + "/") else path


def clean_text(text):
    return re.sub(r"[\x00-\x1f\x7f]", "?", text).encode("utf-8", "replace").decode("utf-8")


def inside(path, base):
    return path == base or path.startswith(base + "/")


def plain_dir(path):
    """A real folder of this user below home, with no symlink on the way and on the same disk as home."""
    if not path.startswith(HOME + "/") or os.path.normpath(path) != path:
        return False
    try:
        device = os.lstat(HOME).st_dev
        current = HOME
        for part in path[len(HOME) + 1:].split("/"):
            current += "/" + part
            meta = os.lstat(current)
            if not stat.S_ISDIR(meta.st_mode) or meta.st_dev != device or meta.st_uid != UID:
                return False
        return True
    except OSError:
        return False


def mount_points():
    if MAC:
        code, text, _ = run(["/sbin/mount"], 10)
        return re.findall(r" on (/.*) \(", text) if code == 0 else None
    try:
        with open("/proc/self/mountinfo", encoding="utf-8", errors="surrogateescape") as table:
            return [re.sub(r"\\([0-7]{3})", lambda m: chr(int(m.group(1), 8)), line.split()[4]) for line in table]
    except OSError:
        return None


def processes():
    """(folder, command) of every process this user runs. None when it can't be read, which blocks deleting."""
    rows = []
    if MAC:
        code, text, _ = run(["/bin/ps", "-axo", "pid=,uid=,args="], 15)
        if code != 0:
            return None
        commands = {}
        for line in text.splitlines():
            parts = line.split(None, 2)
            if len(parts) == 3 and parts[1] == str(UID):
                commands[parts[0]] = parts[2]
        _, text, _ = run(["/usr/sbin/lsof", "-n", "-P", "-w", "-a", "-u", str(UID), "-d", "cwd", "-Fpn"], 30)
        if not text:
            return None
        pid, folders = "", {}
        for line in text.splitlines():
            if line[:1] == "p":
                pid = line[1:]
            elif line[:1] == "n":
                folders[pid] = line[1:]
        for pid, command in commands.items():
            if pid != str(os.getpid()):
                rows.append((folders.get(pid, ""), command))
        return rows
    try:
        pids = [name for name in os.listdir("/proc") if name.isdigit() and int(name) != os.getpid()]
    except OSError:
        return None
    for pid in pids:
        try:
            if os.stat("/proc/" + pid).st_uid != UID:
                continue
            with open("/proc/" + pid + "/cmdline", "rb") as file:
                command = file.read(65536).decode("utf-8", "surrogateescape").replace("\0", " ").strip()
            rows.append((os.readlink("/proc/" + pid + "/cwd"), command))
        except OSError:
            continue
    return rows


def used_by(path, procs):
    """Name of a process that runs in the folder or was started with a path in it."""
    token = re.compile(re.escape(path) + r"(?=[/\s\"':;,]|$)")
    for folder, command in procs:
        if (folder and inside(folder, path)) or token.search(command):
            words = command.split()
            return clean_text(os.path.basename(words[0]).strip("-:") if words else "") or "a program"
    return None


SUM = r'''
{ kind=$1; ino=$2; links=$3; blocks=$4; sub(/^[^ ]+ [^ ]+ [^ ]+ [^ ]+ /, "")
  if (kind == "d" || links == 1) { sum[$0]+=blocks }
  else { seen[ino]++; total[ino]=links; size[ino]=blocks; owner[ino]=$0 } }
END { for (i in seen) if (seen[i] == total[i]) sum[owner[i]]+=size[i]
  for (p in sum) printf "%d %s\n", sum[p]*512, p }
'''


def measure(paths, timeout=150):
    """Bytes that come back when each folder goes. Files shared with folders outside the list don't count (Linux)."""
    sizes = {}
    for start in range(0, len(paths), 200):
        chunk = paths[start:start + 200]
        if MAC:
            _, text, _ = run(["du", "-skx", *chunk], timeout)
            rows = [line.split("\t", 1) for line in text.splitlines()]
            sizes.update({row[1]: int(row[0]) * 1024 for row in rows if len(row) == 2 and row[0].isdigit()})
        else:
            try:
                find = subprocess.Popen(["find", *chunk, "-xdev", "-printf", "%y %i %n %b %H\n"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=ENV)
                total = subprocess.run(["awk", SUM], stdin=find.stdout, stdout=subprocess.PIPE, timeout=timeout, env=ENV)
                find.stdout.close()
                find.wait(5)
            except (OSError, subprocess.TimeoutExpired):
                find.kill()
                continue
            for line in total.stdout.decode("utf-8", "surrogateescape").splitlines():
                size, path = line.split(" ", 1)
                sizes[path] = int(size)
    return sizes


def free_bytes():
    disk = os.statvfs(HOME)
    return disk.f_bavail * disk.f_frsize


def subfolders(path):
    try:
        with os.scandir(path) as entries:
            items = [(entry.name, entry.is_dir(follow_symlinks=False)) for entry in entries]
        return {name for name, _ in items}, sorted(name for name, folder in items if folder)
    except OSError:
        return set(), []


def is_submodule(path):
    try:
        with open(path + "/.git", encoding="utf-8", errors="replace") as file:
            return "/modules/" in file.read(4096)
    except OSError:
        return False


def new_project():
    return {"candidates": [], "nested": False}


def walk(root, project=None):
    """Projects below a folder, with the dependency and build folders each one owns. Never follows symlinks."""
    found = {}
    if project:
        found[project] = new_project()
    device = os.lstat(HOME).st_dev
    stack, visited, complete = [(root, project, 0)], 0, True
    while stack:
        path, owner, depth = stack.pop()
        visited += 1
        if visited > MAX_DIRS:
            complete = False
            break
        names, folders = subfolders(path)
        if ".git" in names and path != HOME and path != owner:
            if owner:
                found[owner]["nested"] = True
            if not is_submodule(path):
                owner = path
                found[path] = new_project()
        if owner:
            for name in list(folders):
                full = path + "/" + name
                kind = None
                if name == "node_modules" or name in BUILDS[1:]:
                    kind = ("deps" if name == "node_modules" else "build") if "package.json" in names else None
                elif name == "target":
                    kind = "build" if "Cargo.toml" in names else None
                elif name in (".venv", "venv") and os.path.isfile(full + "/pyvenv.cfg"):
                    manifest = names & PY_MANIFESTS or any(n.startswith("requirements") and n.endswith(".txt") for n in names)
                    kind = "deps" if manifest else None
                if kind:
                    found[owner]["candidates"].append((full, kind))
                if kind or name == "node_modules":
                    folders.remove(name)
        for name in folders:
            if name in (".git", "node_modules", "__pycache__"):
                continue
            if path == HOME and (name in SKIP_TOP or (name.startswith(".") and name not in HIDDEN_ROOTS)):
                continue
            if os.path.dirname(path) == HOME and path == HOME + "/" + os.path.basename(path) and os.path.basename(path) in HIDDEN_ROOTS and name not in AGENT_CHECKOUTS:
                continue
            full = path + "/" + name
            try:
                if depth + 1 > MAX_DEPTH or os.lstat(full).st_dev != device:
                    continue
            except OSError:
                continue
            stack.append((full, owner, depth + 1))
    return found, complete


def has_lockfile(folder, project):
    while inside(folder, project):
        if any(os.path.isfile(folder + "/" + name) for name in LOCKFILES):
            return True
        folder = os.path.dirname(folder)
    return False


def rebuildable(project, candidates):
    """Keeps the folders git ignores, that hold no tracked file and that a lockfile or manifest can bring back."""
    rows = [(p, kind) for p, kind in candidates if plain_dir(p) and (not p.endswith("/node_modules") or has_lockfile(os.path.dirname(p), project))]
    if not rows:
        return []
    names = [os.path.relpath(p, project) for p, _ in rows]
    code, text, _ = git(project, "check-ignore", "-z", "--stdin", data="\0".join(names).encode("utf-8", "surrogateescape"))
    if code not in (0, 1):
        return []
    ignored = set(z(text))
    code, text, _ = git(project, "ls-files", "-z", "--", *[":(literal)" + n for n in names])
    if code != 0:
        return []
    tracked = z(text)
    return [row for row, name in zip(rows, names) if name in ignored and not any(inside(f, name) for f in tracked)]


def plural(count, word):
    return f"{count} {word}" + ("" if count == 1 else "s")


def inspect(project, found, procs, mounts):
    """Everything known about one project. 'blockers' are the reasons why the whole project can't be removed."""
    row = {"path": project, "blockers": [], "parts": [], "extras": [], "extraCount": 0, "changed": None, "unpushed": None,
           "branch": None, "linked": False, "lastUsedAt": None, "inUse": None, "state": ""}
    blockers = row["blockers"]
    row["inUse"] = used_by(project, procs) if procs is not None else "a program"
    if row["inUse"]:
        blockers.append(f"In use by {row['inUse']}")
    if mounts is None or any(m.startswith(project + "/") for m in mounts):
        blockers.append("Contains another disk")
        return row
    code, text, _ = git(project, "rev-parse", "--show-toplevel", "--absolute-git-dir", "--git-common-dir")
    lines = text.splitlines()
    if code != 0 or len(lines) != 3 or os.path.realpath(lines[0]) != project:
        blockers.append("Git can't read it")
        return row
    git_dir, common = lines[1], os.path.realpath(os.path.join(project, lines[2]))
    row["linked"] = os.path.realpath(git_dir) != common
    row["branch"] = git(project, "symbolic-ref", "--short", "-q", "HEAD")[1].strip() or None
    row["parts"] = rebuildable(project, found["candidates"])

    code, text, _ = git(project, "status", "--porcelain", "-z", "--untracked-files=normal", "--ignore-submodules=none")
    if code != 0:
        blockers.append("Git can't read it")
        return row
    row["changed"] = sum(1 for part in z(text) if re.match(r"[ MADRCUT?!]{2} ", part))
    if row["changed"]:
        blockers.append(plural(row["changed"], "uncommitted change"))
    hidden = [line for line in git(project, "ls-files", "-v")[1].splitlines() if line[:1].islower() or line[:1] == "S"]
    if hidden:
        blockers.append("Hides changed files from git")

    if row["linked"]:
        # The branch stays in the main checkout. Only commits on no branch would be lost.
        limits = ["--not", "--branches", "--tags", "--remotes"]
        code, text, _ = git(project, "rev-list", "--count", "HEAD", *limits)
    else:
        code, text, _ = git(project, "rev-list", "--count", "--branches", "--tags", "HEAD", "--not", "--remotes")
    if code == 0 and text.strip().isdigit():
        row["unpushed"] = int(text)
        if row["unpushed"]:
            blockers.append(plural(row["unpushed"], "commit") + (" on no branch" if row["linked"] else " not pushed"))
    else:
        blockers.append("Has no commits")
    if not row["linked"]:
        if not git(project, "remote")[1].strip():
            blockers.append("Has no remote")
        stashes = len(git(project, "stash", "list")[1].splitlines())
        if stashes:
            blockers.append(plural(stashes, "stash").replace("stashs", "stashes"))
        others = git(project, "worktree", "list", "--porcelain")[1].count("worktree ") - 1
        if others > 0:
            blockers.append(plural(others, "worktree") + (" uses it" if others == 1 else " use it"))
    if found["nested"]:
        blockers.append("Contains another repository")

    # Last work: newest file that isn't ignored, or the last commit, checkout or pull. A fetch doesn't count.
    newest = 0
    for path in [git_dir + "/logs/HEAD"] + [project + "/" + n for n in z(git(project, "ls-files", "-z", "-co", "--exclude-standard")[1])[:60000]]:
        try:
            newest = max(newest, os.lstat(path).st_mtime)
        except OSError:
            pass
    row["lastUsedAt"] = int(newest * 1000) if newest else None

    # Ignored files that no tool brings back, such as .env. They go with the project, so they are shown first.
    parts = [os.path.relpath(p, project) for p, _ in row["parts"]]
    extras = []
    for name in z(git(project, "ls-files", "-z", "-o", "-i", "--exclude-standard", "--directory")[1]):
        if not any(inside(name.rstrip("/"), part) for part in parts):
            extras.append(name)
    extras.sort(key=lambda name: (name.endswith("/"), not os.path.basename(name).startswith(".env"), name))
    shown = [name for name in extras if os.path.basename(name.rstrip("/")) not in NOISE and not name.endswith(".tsbuildinfo")]
    row["extras"], row["extraCount"] = shown[:30], len(shown)
    head = git(project, "rev-parse", "HEAD")[1]
    row["state"] = hashlib.sha256("\0".join([head, *extras]).encode("utf-8", "surrogateescape")).hexdigest()[:24]
    return row


def cache_state(entry, procs):
    ident, label, raw, busy, routine = entry
    paths = [expand(p) for p in raw if os.path.lexists(expand(p))]
    if not paths:
        return None
    state = {"id": ident, "label": label, "paths": paths, "routine": routine, "blocked": None}
    if not all(plain_dir(p) for p in paths):
        state["blocked"] = "Skipped by a safety check"
    elif procs is None:
        state["blocked"] = "Couldn't check what is running"
    elif any(re.search(busy, command) for _, command in procs) or any(used_by(p, procs) for p in paths):
        state["blocked"] = "In use"
    return state


def large_folders_raw():
    """Sizes of the folders near the top of home."""
    roots = [HOME]
    if MAC:
        roots = [HOME + "/" + n for n in subfolders(HOME)[1] if n not in SKIP_TOP and n != ".Trash"]
    sizes = {}
    _, text, _ = run(["du", "-xk", "-d", "2" if MAC else "3", *roots], 200) if roots else (0, "", "")
    for line in text.splitlines():
        size, _, path = line.partition("\t")
        if size.isdigit():
            sizes[path] = int(size) * 1024
    return sizes


def pick_large(sizes, covered):
    """Folders of 1 GB or more that the other lists don't explain. Shown only."""
    limit, rows = 1024 ** 3, []
    for path, size in sizes.items():
        if size < limit or path == HOME or any(inside(path, p) for p in covered):
            continue
        left = size - sum(count for p, count in covered.items() if inside(p, path))
        children = sum(s for p, s in sizes.items() if os.path.dirname(p) == path and s >= limit)
        # The pnpm store shares files with projects, so its folder always looks bigger than what it frees.
        if left >= limit and children < size * 0.6 and os.path.basename(path) != "pnpm":
            rows.append((path, left))
    rows = [row for row in rows if not any(row[0] != p and inside(row[0], p) for p, _ in rows)]
    models = "/usr/share/ollama/.ollama/models"
    if not MAC and os.path.isdir(models):
        rows.extend((p, s) for p, s in measure([models]).items() if s >= limit)
    return sorted(rows, key=lambda item: -item[1])[:15]


def last_change(path):
    newest, seen = 0, 0
    stack = [(path, 0)]
    while stack and seen < 4000:
        folder, depth = stack.pop()
        try:
            with os.scandir(folder) as entries:
                for entry in entries:
                    seen += 1
                    newest = max(newest, entry.stat(follow_symlinks=False).st_mtime)
                    if depth < 2 and entry.is_dir(follow_symlinks=False):
                        stack.append((entry.path, depth + 1))
        except OSError:
            continue
    return int(newest * 1000) if newest else None


def project_json(row, sizes, total):
    blockers = row["blockers"]
    return {"path": clean_text(tilde(row["path"])), "id": base64.urlsafe_b64encode(os.fsencode(row["path"])).decode(),
            "name": clean_text(os.path.basename(row["path"])), "bytes": total,
            "parts": [{"path": clean_text(os.path.relpath(p, row["path"])), "kind": kind, "bytes": sizes.get(p, 0)} for p, kind in row["parts"]],
            "branch": row["branch"] and clean_text(row["branch"]), "linked": row["linked"], "changed": row["changed"], "unpushed": row["unpushed"],
            "lastUsedAt": row["lastUsedAt"], "inUse": row["inUse"], "blockers": [clean_text(b) for b in blockers],
            "extras": [clean_text(e) for e in row["extras"]], "extraCount": row["extraCount"], "state": row["state"]}


def scan(request):
    procs, mounts = processes(), mount_points()
    quick = request.get("quick") is True
    caches = [state for state in (cache_state(entry, procs) for entry in CACHES) if state]
    found, complete = walk(HOME)
    with ThreadPoolExecutor(4) as pool:
        large = None if quick else pool.submit(large_folders_raw)
        rows = list(pool.map(lambda item: inspect(item[0], item[1], procs, mounts), sorted(found.items())))
        cache_sizes = list(pool.map(lambda c: measure(c["paths"]), caches))
        part_sizes = list(pool.map(lambda row: measure([p for p, _ in row["parts"]]) if row["parts"] else {}, rows))
        totals = [{} for _ in rows] if quick else list(pool.map(lambda row: measure([row["path"]]), rows))
        raw = large.result() if large else None
    covered = {}
    for cache, sizes in zip(caches, cache_sizes):
        covered.update({p: sizes.get(p, 0) for p in cache["paths"]})
    for row, total in zip(rows, totals):
        covered[row["path"]] = total.get(row["path"], 0)
    others = [] if raw is None else pick_large(raw, covered)
    disk = os.statvfs(HOME)
    return {"status": "ready", "at": int(time.time() * 1000), "complete": complete,
            "disk": {"freeBytes": free_bytes(), "totalBytes": disk.f_blocks * disk.f_frsize},
            "caches": [{"id": c["id"], "label": c["label"], "path": ", ".join(tilde(p) for p in c["paths"]), "bytes": sum(s.values()),
                        "routine": c["routine"], "blocked": c["blocked"]} for c, s in zip(caches, cache_sizes)],
            "projects": [project_json(row, sizes, total.get(row["path"])) for row, sizes, total in zip(rows, part_sizes, totals)],
            "others": [{"path": clean_text(tilde(p)), "bytes": size, "lastUsedAt": last_change(p)} for p, size in others]}


def make_writable(function, path, _):
    # Some tools write their folders read-only.
    os.chmod(os.path.dirname(path), 0o700)
    if not os.path.islink(path):
        os.chmod(path, 0o700)
    function(path)


def delete(path, keep_root=False):
    if not plain_dir(path) or path == HOME:
        raise OSError("not a plain folder")
    if not keep_root:
        shutil.rmtree(path, onerror=make_writable)
        return
    for name in os.listdir(path):
        full = path + "/" + name
        if os.path.isdir(full) and not os.path.islink(full):
            shutil.rmtree(full, onerror=make_writable)
        else:
            os.unlink(full)


def skipped(reason):
    return {"state": "skipped", "reason": clean_text(reason), "freedBytes": 0}


def clean_cache(item, procs, mounts):
    entry = next((e for e in CACHES if e[0] == item.get("id")), None)
    state = entry and cache_state(entry, procs)
    if not state:
        return skipped("Not found")
    if state["blocked"]:
        return skipped(state["blocked"])
    if mounts is None or any(inside(m, p) for m in mounts for p in state["paths"]):
        return skipped("Contains another disk")
    size = sum(measure(state["paths"]).values())
    for path in state["paths"]:
        delete(path, keep_root=True)
    return {"state": "cleaned", "reason": None, "freedBytes": size}


def load_project(item, procs, mounts):
    path = os.fsdecode(base64.urlsafe_b64decode(str(item.get("id"))))
    if not plain_dir(path) or not os.path.lexists(path + "/.git") or is_submodule(path):
        return None
    found, complete = walk(path, path)
    return inspect(path, found[path], procs, mounts) if complete else None


def clean_parts(item, procs, mounts):
    row = load_project(item, procs, mounts)
    if row is None:
        return skipped("The project is no longer there")
    if row["inUse"]:
        return skipped(f"In use by {row['inUse']}")
    idle = item.get("minIdleDays")
    if idle and (row["lastUsedAt"] is None or time.time() - row["lastUsedAt"] / 1000 < idle * DAY):
        return skipped("Used recently")
    # Only what was shown and still passes every check.
    wanted = set(item.get("parts") or [])
    parts = [p for p, _ in row["parts"] if clean_text(os.path.relpath(p, row["path"])) in wanted]
    if not parts:
        return skipped("Changed since the scan")
    size = sum(measure(parts).values())
    for path in parts:
        delete(path)
    return {"state": "cleaned", "reason": None, "freedBytes": size}


def not_on_remote(project):
    """Asks the remotes themselves, because the local copy of their branches can be out of date."""
    known = set()
    for remote in git(project, "remote")[1].split():
        code, text, _ = git(project, "ls-remote", remote, timeout=30)
        if code != 0:
            return "Couldn't reach its remote to check that everything is pushed"
        known.update(line.split("\t")[0] for line in text.splitlines() if re.match(r"[0-9a-f]{40,64}\t", line))
    if not known:
        return "Its remote has no commits"
    _, text, _ = git(project, "cat-file", "--batch-check=%(objectname) %(objecttype)", data="\n".join(known).encode())
    have = [line.split()[0] for line in text.splitlines() if line.endswith((" commit", " tag"))]
    code, text, _ = git(project, "rev-list", "--count", "--branches", "--tags", "HEAD", "--stdin", data="".join("^" + sha + "\n" for sha in have).encode())
    if code != 0 or not text.strip().isdigit():
        return "Couldn't check that everything is pushed"
    return plural(int(text), "commit") + " not on its remote" if int(text) else None


def remove_project(item, procs, mounts):
    row = load_project(item, procs, mounts)
    if row is None:
        return skipped("The project is no longer there")
    path = row["path"]
    if item.get("name") != clean_text(os.path.basename(path)):
        return skipped("The name doesn't match")
    if row["blockers"]:
        return skipped(", ".join(row["blockers"]))
    if not row["state"] or item.get("state") != row["state"]:
        return skipped("It changed since the scan. Scan again")
    if not row["linked"]:
        problem = not_on_remote(path)
        if problem:
            return skipped(problem)
    size = measure([path]).get(path, 0)
    procs = processes()
    if procs is None or used_by(path, procs):
        return skipped("In use")
    if row["linked"]:
        common = os.path.realpath(os.path.join(path, git(path, "rev-parse", "--git-common-dir")[1].strip()))
        code, _, error = run(["git", "--git-dir", common, "worktree", "remove", path], 600)
        if code != 0:
            return {"state": "failed", "reason": clean_text(error.strip().split("\n")[-1])[:200] or "Git couldn't remove it", "freedBytes": 0}
    else:
        delete(path)
    return {"state": "cleaned", "reason": None, "freedBytes": size}


def clean(request):
    mounts = mount_points()
    actions = {"cache": clean_cache, "parts": clean_parts, "project": remove_project}
    results = []
    # Stops by itself before the app gives up waiting, so nothing is deleted after the app says it ended.
    deadline = time.monotonic() + request.get("seconds", 0)
    for item in request.get("items", [])[:500]:
        if time.monotonic() >= deadline:
            results.append({"kind": item.get("kind"), "id": item.get("id"), **skipped("Not reached in time")})
            continue
        try:
            # Read again for each one: something may have started while the others were deleted.
            outcome = actions[item["kind"]](item, processes(), mounts)
        except Exception as error:
            outcome = {"state": "failed", "reason": clean_text(getattr(error, "strerror", None) or "Couldn't finish"), "freedBytes": 0}
        results.append({"kind": item.get("kind"), "id": item.get("id"), **outcome})
    return {"status": "done", "results": results, "freeBytes": free_bytes()}


def main():
    request = json.loads(base64.b64decode(sys.argv[1]))
    if UID == 0 or HOME == "/" or HOME.count("/") < 2 or not os.path.isdir(HOME):
        result = {"status": "unavailable", "reason": "Cleanup needs a normal user's home folder."}
    elif not shutil.which("git"):
        result = {"status": "unavailable", "reason": "Cleanup needs git on this computer."}
    else:
        os.nice(10)
        result = clean(request) if request.get("op") == "clean" else scan(request)
    print("@@SPACE " + json.dumps(result))


main()
