<p align="center">
  <img src="apps/site/assets/icon.png" width="96" alt="Done. dinosaur working at a computer">
</p>

<h1 align="center">Elsewhere</h1>

<p align="center"><strong>Build on your PC. Preview on your Mac.</strong><br>
A desktop app by Done.</p>

<p align="center">
  <a href="https://github.com/Eliezir/elsewhere/releases/latest">Download Elsewhere</a> ·
  <a href="#connect-your-mac-to-wsl">Quick start</a> ·
  <a href="docs/DEV-PREVIEW.md">Renderer setup</a> ·
  <a href="https://eliezir.github.io/elsewhere/">Website</a>
</p>

Elsewhere connects your Mac to a development PC over SSH. See which projects are running in WSL, open each Electron renderer in its own Mac window, and check how much disk space you have left. Your files and build tools stay on the PC.

![Elsewhere Home showing three running projects, Git details, WSL disk space and shortcuts](docs/screenshots/home.png)

*Screenshots use sample projects and readings.*

## Install

**For Dev Preview and WSL storage review, install Elsewhere on the Mac.** The PC needs a reachable SSH session into WSL. Add the Windows app for local Work/Game preferences, OpenRGB lighting and turning the lights off when you leave home.

| Computer | Download v0.7.0 |
| --- | --- |
| Mac with Apple silicon | [DMG](https://github.com/Eliezir/elsewhere/releases/download/v0.7.0/Elsewhere-0.7.0-arm64.dmg) · [ZIP](https://github.com/Eliezir/elsewhere/releases/download/v0.7.0/Elsewhere-0.7.0-arm64.zip) |
| Mac with Intel processor | [DMG](https://github.com/Eliezir/elsewhere/releases/download/v0.7.0/Elsewhere-0.7.0-x64.dmg) · [ZIP](https://github.com/Eliezir/elsewhere/releases/download/v0.7.0/Elsewhere-0.7.0-x64.zip) |
| Windows x64 preview | [EXE installer](https://github.com/Eliezir/elsewhere/releases/download/v0.7.0/Elsewhere-0.7.0-x64.exe) |

The packages are unsigned. Download them from the [GitHub release](https://github.com/Eliezir/elsewhere/releases/tag/v0.7.0). On macOS, open the DMG and drag Elsewhere into Applications. On Windows, run the installer.

Version 0.7.0 wakes the PC from any network on the Mac too: one **Wake** button asks Alexa and also tries the home network. Your existing Git worktrees stay on disk.

## Connect your Mac to WSL

1. Connect the Mac and PC to the same [Tailscale](https://tailscale.com) network. From Terminal on the Mac, run `ssh <user>@<host> uname -s` with your SSH user and host. The command should print `Linux`. Verify the host identity and complete any SSH approval before continuing.
2. Open **Settings → Connection**. Choose **PC**, enter the host address and SSH user, then select **Test connection**. You can add more computers and switch between them in the same place.
3. In a Git checkout in WSL, start the project's Electron Vite development server. For a headless renderer, follow the [opt-in instructions](docs/DEV-PREVIEW.md). Give each project its own IPv4 loopback port.
4. Open **Dev Preview → Scan WSL** on your Mac. Check the branch and port, then select **Open preview**. Open a second project and edit a renderer file in the first. Only the first window should update.

![Dev Preview with a branch, a detached commit and a project without branch information](docs/screenshots/dev-preview.png)

Each preview uses a separate, temporary browser session through an SSH tunnel. Elsewhere runs the renderer without loading the project's Electron main process or preload on your Mac. Features that depend on native APIs may be unavailable. Ordinary Vite servers are excluded.

## What you can do

### Check the connection

Click the macOS menu bar icon to open a running project's preview, lend the keyboard and mouse to the PC, switch its lights, use the power controls and see free disk space. If the PC is about to shut down for being idle, **Keep it on** cancels it. The icon changes when the PC doesn't answer or SSH needs approval. Right-click to open a section or quit. **⌘Q** closes the window and leaves Elsewhere in the menu bar; **⌥⌘Q**, or Quit in the Dock, quits it. When a newer version is out you get a notification, and the link is at the bottom of Settings. Switching hosts closes the previous preview windows and clears their connection status.

<p align="center">
  <img src="docs/screenshots/menu-connected.png" width="45%" alt="Connected menu with preview count and WSL disk space">
  <img src="docs/screenshots/menu-offline.png" width="45%" alt="No response menu with a timestamp on the last reading">
</p>

If a host needs approval, open **Settings → Connection** and review the selected computer before approving in the browser. **Checking SSH** means a probe is pending. **No host configured** means you need to add a computer.

### Review storage

**Home → Review storage** opens Cleanup. WSL free space excludes reserved filesystem blocks. The Windows drive can have a different amount available.

- **Scan with Claude** measures package caches, your projects and other large folders in WSL or on this Mac. The computer's own Claude Code gets their names, sizes, dates and git status, never file contents, and adds advice. Without Claude Code you still get the list.
- **You choose what goes.** Pick a computer, then a tab: Overview, Projects, Dependencies, Caches, Folders or Routines. **Dependencies** keeps your code. **Projects** deletes whole projects, several at once if you like, and only if no work would be lost. You review everything in one list, and hold the button if it includes whole projects. Elsewhere checks every folder again before deleting and skips anything in use.
- **Routines** can clear package caches and old project files every week or month, or remind you about old projects. They are off by default and never remove a whole project. See [Cleanup](docs/CLEANUP.md).
- On Windows, **Clear app cache** only clears Elsewhere's own HTTP cache.
- With disk notifications enabled, Elsewhere checks the active Windows profile weekly while the app is running. Click the reminder to open Cleanup. Manage disk, connection and forwarding alerts in **Settings → Notifications**.

### Control the PC

| Task | Where to start |
| --- | --- |
| Sleep, shut down or restart | Open **Home → Power** and hold the relevant button. Review any warning about active work. |
| Wake the PC | **Wake** works from any network through Alexa, and directly on the PC's own network. [Set it up](docs/wol/README.md). |
| Switch to gaming | The Mac’s **PC mode** action can stop WSL and Lan Mouse. The Windows app stores its own Work, Game or Unknown preference separately. |
| Share a keyboard and mouse | Open **Home → Lan Mouse** on the Mac. Both computers need [Lan Mouse](https://github.com/feschber/lan-mouse). |
| Control lighting | Configure two [OpenRGB profiles](docs/OPENRGB.md) on Windows. One switch turns the lights off and on. Pair the Mac for remote control in Work Mode. |
| Lights off when you leave | On Windows, enter your Mac's local name under **PC lighting** and turn on **Turn lights off when I'm away**. The PC watches for the Mac on the home network; see [OpenRGB](docs/OPENRGB.md#lights-off-when-you-leave). |

[Automatic sleep](docs/WORK-MODE-IDLE-SLEEP.md) runs in the Windows app and is off by default. Start with **Only log** to see when it would sleep. To turn the PC off one time after the work is done, use **Shut down when finished** on Home, in the menu bar or in the [phone app](docs/MOBILE.md). The separate idle shutdown in **Settings → PC & Peripherals** on the Mac only looks at WSL and can turn the PC off while someone is using Windows.

## Troubleshooting

- **No SSH response** — Check that the selected address and user work from Terminal with `ssh -o BatchMode=yes <user>@<host> echo ok`. Review Tailscale connectivity and SSH approval in Connection settings.
- **Project missing** — Confirm the server runs under the selected SSH user, inside a Git checkout, with a supported launcher. Check that WSL has `ss`, `curl`, `git` and, for headless TSX detection, `python3`.
- **Preview opens but edits do not appear** — Check the project's hot-reload WebSocket configuration. Hardcoded hostnames and ports can bypass the forwarded origin. See the [Dev Preview guide](docs/DEV-PREVIEW.md).
- **Wake is greyed out** — Set up **Wake with Alexa** or save the PC's MAC address, in **Settings → Connection → Manage computers**. A MAC address alone only works on the PC's own network.

## Development

Use the Node version in [`.nvmrc`](.nvmrc) and pnpm 10.32.1. Run these commands from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

| Directory | Contents |
| --- | --- |
| [apps/desktop](apps/desktop) | Electron app, React UI, beUI components and desktop services |
| [packages/shared](packages/shared) | Shared types, Zod schemas and IPC contract |
| [apps/daemon](apps/daemon) | Legacy VM service. The desktop app works without it. |
| [mods/workbench](mods/workbench) | Optional Claude Code and Claude Desktop plugin for project ports |

<details>
<summary>Checks, packaging and releases</summary>

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm --filter @vmc/desktop package       # macOS
pnpm --filter @vmc/desktop package:win   # Windows
```

Local packages go into `apps/desktop/release`. The [release workflow](.github/workflows/release.yml) publishes Mac and Windows downloads when a version tag matching `v*` is pushed.

To capture the menu bar popover during development, run the following from the repository root on a Mac.

```bash
pnpm --filter @vmc/desktop build
cd apps/desktop && VMC_DEBUG_VIEW=popover VMC_DEBUG_SCREENSHOT=/tmp/popover.png pnpm exec electron .
```

</details>

<details>
<summary>Optional Claude Code plugin</summary>

Workbench adds a Ports pane and shows the branch and ports in the status line. In Claude Code, run the following command.

```text
/plugin install workbench --marketplace Eliezir/elsewhere
```

In Claude Desktop, open Plugins, add the `Eliezir/elsewhere` marketplace and select Workbench.

</details>

## License

[MIT](LICENSE)
