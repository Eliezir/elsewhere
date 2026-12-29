# Cleanup

Pick a computer at the top of **Cleanup** (WSL over SSH, or this Mac), then **Scan with Claude**. The scan only reads.

| Tab | What it's for |
| --- | --- |
| Overview | Old projects, their dependencies, caches and Claude's picks, each chosen in one click |
| Projects | Delete whole projects |
| Dependencies | Clear dependencies and build files, and keep the code |
| Caches | Clear package caches |
| Folders | Other large folders, to look at only |
| Routines | Clear on a schedule |

Nothing is ticked for you. What you tick in any tab adds up in the bar at the bottom. **Review** lists all of it before you delete. If it includes whole projects, you hold the button to confirm.

## What it finds

| Group | What it is | What you can do |
| --- | --- | --- |
| Package caches | npm, npx, pnpm, Bun, Yarn, pip, uv, Cargo, node-gyp, Electron, Playwright, Homebrew | Clear the ones you tick |
| Projects | Git checkouts and worktrees in your home folder | Clear dependencies and build files, or delete the project |
| Other large folders | Anything else of 1 GB or more | Look only |

On a Mac it leaves out Library (apart from the caches above), Desktop, Documents, Downloads and media folders, because macOS asks for permission to read them. It needs `git` and Python 3 on the computer it scans.

"Last used" is the newest file that git doesn't ignore, or the last commit, checkout or pull.

## Rules for deleting

The app decides what can be deleted. Claude's advice can only make it more careful. Every item is checked again right before it is deleted.

**Dependencies and build files** (`node_modules`, `.venv`, `target`, `.next`, `.nuxt`, `.turbo`, `.svelte-kit`, `.parcel-cache`): git ignores the folder, no file in it is tracked, it sits next to the manifest that rebuilds it (`node_modules` also needs a lockfile), it isn't a symlink, and no process uses the project.

**Whole projects**, one or several at once. Each one is checked on its own, and one that fails is skipped:

- No uncommitted changes, stashes, nested repositories or other worktrees that use it.
- Every commit on every branch and tag is on the remote. Elsewhere asks the remote itself, because the local copy can be out of date.
- Files git ignores, such as `.env`, are listed first. If they change after the scan, you have to scan again.
- A worktree is removed with `git worktree remove`. Its branch stays in the main checkout, with any commits you haven't pushed.

## From the Android app

**Free up space** scans WSL only and offers package caches, dependencies and build files, with the same rules and the same check right before deleting. It can't delete whole projects, set routines or ask Claude.

The work runs on the PC, so it continues if you close the app. If the list changed since you ticked it, nothing is deleted and the app shows the new list.

## Routines

Off by default, set per computer, and run by Elsewhere while it is open and the computer is reachable. They never wake a PC. The first run is one full period after you turn a routine on.

- **Clear package caches** leaves out the pnpm and uv stores and Playwright browsers.
- **Clear old project files** only touches projects unused for 30, 60 or 90 days.
- **Remind me about old projects** only sends a notification.

## What Claude sees

The computer's own Claude Code runs with no tools, no project settings and no saved session. It gets one line per item with the path, size, last use and git status. It counts toward that account's usage. Routines don't use Claude.
