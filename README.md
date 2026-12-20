<p align="center">
  <img src="docs/icon.png" alt="Elsewhere app icon" width="112" />
</p>

<p align="center">
  <img src="docs/banner.png" alt="Elsewhere: your dev PC, one click away" />
</p>

<p align="center">
  <a href="https://github.com/Eliezir/elsewhere/releases/latest">Download</a> ·
  <a href="https://eliezir.github.io/elsewhere/">Website</a> ·
  <a href="https://github.com/Eliezir/elsewhere/releases">Releases</a>
</p>

# Elsewhere

**Your dev PC, one click away.** Elsewhere is a desktop app that connects your Mac to the machine you build on, usually a PC or a VM on your [Tailscale](https://tailscale.com) network. It shows whether the machine is online, wakes it, puts it to sleep or shuts it down, switches it between dev and gaming mode, lends it your keyboard and mouse, and forwards dev-server ports in the background. Everything goes over the SSH connection you already have. There are no servers of ours, no account and no analytics.

<p align="center">
  <a href="https://github.com/Eliezir/elsewhere/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Eliezir/elsewhere?color=7c5cff&label=release" /></a>
  <img alt="Platforms" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20preview-1c1633" />
  <img alt="License" src="https://img.shields.io/github/license/Eliezir/elsewhere?color=7c5cff" />
</p>

## Features

**Home and Dev Preview**
- Home shows running projects with Git branches or detached commits, disk headroom and shortcuts to power, OpenRGB and Lan Mouse.
- [Dev Preview](docs/DEV-PREVIEW.md) detects supported Electron renderers on the selected WSL host. Open each in a separate Mac window with independent hot reload. The preview runs without the project’s main or preload scripts.
- Existing Git worktrees stay on disk when updating. The Worktrees tab is no longer in the sidebar.

**Connection**
- Switch hosts in the top bar. Changing the selected host closes existing preview windows and clears the previous connection status.
- The macOS menu bar shows connection status and timestamps for earlier readings. Right-click for navigation and Quit. Power controls are in Home.
- Review Tailscale and SSH approval requests in Settings → Connection.

**Power**
- **Wake** sends a local Wake-on-LAN request, or lets you use an existing Alexa routine separately when away. **Check SSH** confirms a fresh connection to the selected PC; a wake request alone does not confirm it is awake.
- **Sleep**, **Shut down** and **Restart** run over SSH. Each one is a **press and hold**, so a stray click never ends a session.
- **Home/Away preview on Windows** uses an optional [Android sender](docs/PHONE-PRESENCE.md) or a temporary manual setting. Missing signals are Unknown. No location history or power actions.
- **Idle sleep preview** checks the current WSL activity snapshot without starting the idle watcher or taking a power action. It reports detected activity or leaves the decision unknown; it does not verify Windows input, games, remote sessions, or elapsed idle time.
- Optional **shut down or sleep when idle**: a watcher on the machine that does nothing while a build, agent or dev server is busy.

**Gaming mode**
- In Elsewhere on Windows, Settings can save this PC’s local Work/Game/Unknown selection. It does not change WSL or power and is separate from the Mac Gaming Mode action.
- Stops the development environment on the PC so it is free for games, and returns to dev mode on its own the next time the PC starts.
- Review the confirmation before switching. Elsewhere warns if something is still running.

**Lan Mouse** (macOS)
- Open and close [Lan Mouse](https://github.com/feschber/lan-mouse) on the PC and on your Mac from the main window, borrow the keyboard and mouse for 15 minutes, and release them with a shortcut. Setup is guided, including the fingerprint authorization.

**Notifications**
- Native notifications when the machine goes offline, comes back, a disk is nearly full, or a port can't be forwarded. Each can be switched off in Settings.

**Ports and storage**
- Elsewhere forwards project ports over SSH and can choose a free local port if the requested one is busy.
- **Cleanup** shows the space available to your account inside WSL. This figure excludes reserved blocks and can differ from free space on the Windows drive.
- **Check caches** reviews the default npm, pip and node-gyp cache folders in a supported WSL Linux home. Folder sizes are estimates. Dates describe the folders themselves. The confirmation rehearsal uses sample data and WSL cleanup stays read-only.
- While Elsewhere is running with disk notifications enabled, it checks the active Windows profile weekly. Click the reminder to open Cleanup.
- **Clear app cache** on Windows requires native confirmation and removes only Elsewhere’s rebuildable HTTP cache.

**More than one machine**
- Add a second host, such as a VM, and choose the primary one. Each host can be switched on or off in Settings.

## Install

**macOS:** download the latest `.dmg` from the [releases page](https://github.com/Eliezir/elsewhere/releases). The build is not signed yet, so on first launch right-click the app and choose Open (or run `xattr -dr com.apple.quarantine /Applications/Elsewhere.app`).

**Windows (preview):** download the `.exe` installer from the same page. It is unsigned, so SmartScreen shows a warning: choose More info, then Run anyway. Connection health, ports and forwarding, storage and Tailscale are the parts built for Windows. Lan Mouse control is available on macOS only for now. It needs the OpenSSH client, included with Windows 10 and 11.

## Quick start

1. Put your Mac and the PC on the same Tailscale network and make sure `ssh <user>@<host>` works. Tailscale SSH may ask you to approve the first connection in a browser, and Elsewhere shows an **Approve** button when it does.
2. Open Settings in Elsewhere and enter the machine's Tailscale host name and user.
3. For local **Wake**, add the machine's MAC address in Settings and enable Wake-on-LAN on the PC. If you already wake it remotely via Alexa, select **Existing Alexa routine** and check SSH after running the routine yourself. The steps for Windows with WSL are in [`docs/wol`](docs/wol).

## How it works

- **Connection.** A background loop checks the selected machine over SSH every few seconds. The Windows Work/Game selection is local to the PC.
- **Power.** Local Wake is a Wake-on-LAN magic packet to the local broadcast address; Alexa wake happens outside the app. Sleep, shut down and restart run detached on the machine, so they still finish after the SSH session they started from ends.
- **Ports.** Elsewhere lists listeners with `ss` over SSH, finds the folder and git branch each one runs from, and opens one `ssh -L` tunnel per project port from the same loop.
- **Moves.** Each project gets a bare hub repository on the machine. The branch is pushed to a private ref, a worktree is created from it, and Claude session folders are copied with the path inside them rewritten. Bringing work back is fast-forward only.

## Claude Code mods

The `mods/` folder holds mods for Claude Code and the Code tab of Claude Desktop. `workbench` adds a Ports pane (`/ports`) for the folder a session runs in, with Kill, and puts the branch and ports in the status line.

```text
/plugin install workbench --marketplace Eliezir/elsewhere
```

In Claude Desktop, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `Eliezir/elsewhere`, then Add plugin.

## Troubleshooting

- **Elsewhere says the machine is unreachable.** Check Tailscale is connected and that `ssh <user>@<host> echo ok` prints `ok` without a prompt.
- **Local Wake does nothing.** The MAC address must be set in Settings, the Mac and PC must be on the same network, and Wake-on-LAN must be enabled in the PC's BIOS and network adapter. For an existing Alexa routine use **Check SSH** after triggering the routine. See [`docs/wol`](docs/wol).
- **Tailscale keeps asking for SSH approval.** Elsewhere shows a dot on its menu bar icon and an **Approve SSH access** button. To stop the prompts, open your tailnet's access rules and set **Check mode** to **Off** for the SSH rule (`"action": "accept"`), or raise `checkPeriod` up to `168h`.
- **`localhost:5173` opens a different project.** Something else on your Mac holds that port. Use the link on the port's row, or pin a port.
- **Remote Control, phone apps and similar features** depend on your Claude plan. Elsewhere does not need them.

## Layout

- `apps/desktop`: Electron app (electron-vite, React, Tailwind v4, Base UI, Motion, TanStack Query)
- `apps/daemon`: legacy Node service for a VM, no longer used by the app
- `packages/shared`: Zod schemas and the IPC contract shared by both

## Commands

```bash
pnpm install
pnpm dev          # Electron app in dev mode
pnpm build
pnpm typecheck
pnpm test
pnpm lint
pnpm --filter @vmc/desktop package       # macOS .dmg and .zip in apps/desktop/release
pnpm --filter @vmc/desktop package:win   # Windows installer (run on Windows)
```

Render the popover to a PNG without clicking the tray:

```bash
pnpm --filter @vmc/desktop build
cd apps/desktop && VMC_DEBUG_SCREENSHOT=/tmp/popover.png pnpm exec electron .
```

## Releases

Push a tag such as `v0.1.0` and the Release workflow builds the macOS and Windows apps and attaches the `.dmg`, `.zip` and `.exe` files to a GitHub release.

## License

MIT
