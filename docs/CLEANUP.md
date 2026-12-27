# Cleanup

**Cleanup → Scan with Claude** looks at one computer: WSL over SSH, or this Mac. The scan only reads.

## What it finds

| Group | What it is | What you can do |
| --- | --- | --- |
| Package caches | npm, npx, pnpm, Bun, Yarn, pip, uv, Cargo, node-gyp, Electron, Playwright, Homebrew | Clear the ones you tick |
| Projects | Git checkouts and worktrees in your home folder | Clear dependencies and build files, or remove the project |
| Other large folders | Anything else of 1 GB or more | Look only |

On a Mac it leaves out Library (apart from the caches above), Desktop, Documents, Downloads and media folders, because macOS asks for permission to read them. It needs `git` and Python 3 on the computer it scans.

"Last used" is the newest file that git doesn't ignore, or the last commit, checkout or pull.

## Rules for deleting

The app decides what can be deleted. Claude's advice can only make it more careful. Every item is checked again right before it is deleted.

**Dependencies and build files** (`node_modules`, `.venv`, `target`, `.next`, `.nuxt`, `.turbo`, `.svelte-kit`, `.parcel-cache`): git ignores the folder, no file in it is tracked, it sits next to the manifest that rebuilds it (`node_modules` also needs a lockfile), it isn't a symlink, and no process uses the project.

**Whole projects**, one at a time after typing the name:

- No uncommitted changes, stashes, nested repositories or other worktrees that use it.
- Every commit on every branch and tag is on the remote. Elsewhere asks the remote itself, because the local copy can be out of date.
- Files git ignores, such as `.env`, are listed first. If they change after the scan, you have to scan again.
- A worktree is removed with `git worktree remove`. Its branch stays.

## Routines

Off by default, set per computer, and run by Elsewhere while it is open and the computer is reachable. They never wake a PC. The first run is one full period after you turn a routine on.

- **Clear package caches** leaves out the pnpm and uv stores and Playwright browsers.
- **Clear old project files** only touches projects unused for 30, 60 or 90 days.
- **Remind me about old projects** only sends a notification.

## What Claude sees

The computer's own Claude Code runs with no tools, no project settings and no saved session. It gets one line per item with the path, size, last use and git status. It counts toward that account's usage. Routines don't use Claude.
