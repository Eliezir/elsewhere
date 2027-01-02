<p align="center">
  <a href="https://eliezir.github.io/elsewhere/"><img src="docs/banner.jpg" alt="Elsewhere: your PC, wherever you are. For Mac, Windows and Android."></a>
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> ·
  <a href="https://eliezir.github.io/elsewhere/">Website</a> ·
  <a href="#connect-your-mac-to-wsl">Quick start</a> ·
  <a href="docs/MOBILE.md">Android app</a> ·
  <a href="#development">Development</a>
</p>

Elsewhere is a remote for your own PC. See what it's doing, put it to sleep, and wake it again from any network, with your phone or your Mac. The phone also shows what your coding agents are asking. The apps talk to the PC over your own [Tailscale](https://tailscale.com) network, with no Elsewhere account or server. Waking from far away goes through Alexa. It's made for a Windows PC with WSL.

![The Android app: two open questions from coding agents, shut down when finished, the PC asleep, and the PC waking up](docs/screenshots/phone.png)

*The sky says it before the words do: sunset is on, night is asleep, dawn is waking. All pictures use sample projects.*

## What it does

**On your phone**

- **Sleep, wake, shut down or restart** in the app, in a notification while you're out, in a widget, or with a quick settings tile.
- **Shut down when finished** turns the PC off by itself after the last agent and build are done, so you can go to bed.
- **Questions from your agents** come first. A tap opens the chat in [T3 Code](https://t3.codes), where you answer.
- **Lights and disk space**: switch the PC's RGB, and clear package caches and old build files.

**On your Mac**

- **Dev Preview** opens each Electron project that runs in WSL in its own Mac window, with hot reload.
- **Cleanup** lets Claude Code look at what takes up space, on the PC or the Mac. You choose what goes.
- **The menu bar** has the running projects, lights, power, disk space and a switch that lends your keyboard and mouse to the PC.

**On the PC**

- **Automatic sleep** when nobody and nothing is using it, **lights off when you leave home**, and separate Work and Game modes.

![Elsewhere on the Mac: running projects, disk space, connection, and shortcuts for power, lights and the shared keyboard](docs/screenshots/home.png)

## Install

| Computer | Download v0.8.0 |
| --- | --- |
| Mac with Apple silicon | [DMG](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-0.8.0-arm64.dmg) · [ZIP](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-0.8.0-arm64.zip) |
| Mac with Intel processor | [DMG](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-0.8.0-x64.dmg) · [ZIP](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-0.8.0-x64.zip) |
| Windows x64 | [EXE installer](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-0.8.0-x64.exe) |
| Android phone | [APK](https://github.com/Eliezir/elsewhere/releases/download/v0.8.0/Elsewhere-Android-0.7.0.apk) |

The Mac and Windows packages are unsigned, so the first start shows a warning. On macOS, open the DMG and drag Elsewhere into Applications. On Windows, run the installer. On Android, open the APK and allow the install when the phone asks. More in the [Android guide](docs/MOBILE.md#install-it).

**Which ones do you need?** The Mac app does Dev Preview, Cleanup and remote control, and needs an SSH session into WSL. The Windows app runs on the PC itself, for automatic sleep, lighting and Work/Game modes. Either one can turn on the [Android app](docs/MOBILE.md#turn-it-on) and show its pairing code.

## Connect your Mac to WSL

1. Connect the Mac and PC to the same [Tailscale](https://tailscale.com) network. From Terminal on the Mac, run `ssh <user>@<host> uname -s` with your SSH user and host. The command should print `Linux`. Verify the host identity and complete any SSH approval before continuing.
2. Open Elsewhere. The first start asks for the PC's address and Linux user name, then what you want to use: Dev Preview, Cleanup, lights, shared keyboard and gaming mode. What you leave out disappears and doesn't run in the background. A short tour then shows where everything is. Change your choices or see the tour again in **Settings → Features**, and the computers in **Settings → Connection**.
3. In a Git checkout in WSL, start the project's Electron Vite development server. For a headless renderer, follow the [opt-in instructions](docs/DEV-PREVIEW.md). Give each project its own IPv4 loopback port.
4. Open **Dev Preview → Scan WSL** on your Mac. Check the branch and port, then select **Open preview**. Open a second project and edit a renderer file in the first. Only the first window should update.

![Dev Preview with three projects, their Git branches and ports](docs/screenshots/dev-preview.png)

Each preview uses a separate, temporary browser session through an SSH tunnel. Elsewhere runs the renderer without loading the project's Electron main process or preload on your Mac. Features that depend on native APIs may be unavailable. Ordinary Vite servers are excluded.

## Using it

### Check the connection

Click the macOS menu bar icon to open a running project's preview, lend the keyboard and mouse to the PC, switch its lights, use the power controls and see free disk space. If the PC is about to shut down for being idle, **Keep it on** cancels it. The icon changes when the PC doesn't answer or SSH needs approval. Right-click to open a section or quit. **⌘Q** closes the window and leaves Elsewhere in the menu bar; **⌥⌘Q**, or Quit in the Dock, quits it. When a newer version is out you get a notification, and **Update** shows in the sidebar and in the menu bar panel. It downloads the right file and says how to install it. Switching hosts closes the previous preview windows and clears their connection status.

<p align="center">
  <img src="docs/screenshots/menu.png" width="360" alt="Menu bar window with running projects, keyboard and mouse, lights, shut down when finished, power and disk space">
</p>

If a host needs approval, open **Settings → Connection** and review the selected computer before approving in the browser. **Checking SSH** means a probe is pending. **No host configured** means you need to add a computer.

### Choose a theme

**Settings → Appearance → Theme** has four places, Forest, Lake, Meadow and Snow, and two more:

- **Clear** has no picture, in light, dark, or the same as your computer. On a Mac, and on Windows 11 from version 22H2, your desktop shows through the window.
- **Weather** changes with the sky of a town you choose: sun, clouds, fog, rain, snow, sunrise, sunset and night.

The cabin in each place is your PC. Its light is on while the PC is. The menu bar panel follows the theme, and the Android app has its own choice in its settings.

The weather comes from [Open-Meteo](https://open-meteo.com/), without an account. It gets the town you typed, rounded to about 11 km, and nothing else about you or your PC. Like any website, it sees your internet address. Without the Weather theme, Elsewhere never contacts it.

### Review storage

**Home → Review storage** opens Cleanup. WSL free space excludes reserved filesystem blocks. The Windows drive can have a different amount available.

![Cleanup with old projects, their dependencies and package caches, and how much each would free](docs/screenshots/cleanup.png)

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

- **No SSH response**: Check that the selected address and user work from Terminal with `ssh -o BatchMode=yes <user>@<host> echo ok`. Review Tailscale connectivity and SSH approval in Connection settings.
- **Project missing**: Confirm the server runs under the selected SSH user, inside a Git checkout, with a supported launcher. Check that WSL has `ss`, `curl`, `git` and, for headless TSX detection, `python3`.
- **Preview opens but edits do not appear**: Check the project's hot-reload WebSocket configuration. Hardcoded hostnames and ports can bypass the forwarded origin. See the [Dev Preview guide](docs/DEV-PREVIEW.md).
- **Wake is greyed out**: Set up a home helper (another computer that stays on at home) or Alexa, or save the PC's MAC address, in **Settings → Connection → Manage computers**. A MAC address alone only works on the PC's own network.

## Development

Use the Node version in [`.nvmrc`](.nvmrc) and pnpm 10.32.1. Run these commands from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

| Directory | Contents |
| --- | --- |
| [apps/desktop](apps/desktop) | Electron app for Mac and Windows |
| [packages/shared](packages/shared) | Shared types, Zod schemas and IPC contract |
| [apps/mobile](apps/mobile) | Android app, in Expo and React Native |
| [apps/daemon](apps/daemon) | Small server in WSL that the Android app talks to |
| [apps/site](apps/site) | The website |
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
