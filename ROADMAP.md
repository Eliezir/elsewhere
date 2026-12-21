# Elsewhere feature roadmap

Status snapshot: 2026-12-21, after PRs #20, #21, #23 and #25–#28 merged. This is a handoff and acceptance checklist, not a list of shipped features.

Elsewhere is the Mac companion for a Windows development PC running WSL. **Dev Preview and Cleanup are the primary surfaces**; keep connection status and quick actions easy to reach from the Home screen and menu bar. Follow the [Elsewhere by Done. design](https://www.figma.com/design/iVFLNZMZn6eLWirFnrXpST?node-id=64-2) and use beUI components. Keep Worktrees out of navigation without removing or modifying users' Git worktrees. The standalone Done. app is out of scope.

## Where to start

- **Released:** [v0.4.7](https://github.com/Eliezir/elsewhere/releases/tag/v0.4.7) is the latest published release, with [macOS and Windows installers](https://github.com/Eliezir/elsewhere/releases/expanded_assets/v0.4.7). Use this or a verified successor, not v0.4.4 or the old RC, for RGB QA. Start from current `main`: the candidate feature batch [#20](https://github.com/Eliezir/elsewhere/pull/20), the Mac bundle and other fixes [#21](https://github.com/Eliezir/elsewhere/pull/21), and the distinct loading, failed, empty and ready project states [#23](https://github.com/Eliezir/elsewhere/pull/23) are merged. [PR CI passed](https://github.com/Eliezir/elsewhere/actions/runs/50811445763); this is not packaged-app validation.
- **Superseded artifact:** The `0.4.3-rc.0` CI download at `bed311e` failed native Mac signature verification. Do not use it for the retest.
- **Current release gate:** #21 reports that a local ad-hoc-signed arm64 app directory passed strict signature verification and launched with separate user data. No corrected downloaded DMG and normal launch on a clean Mac have been verified. Ad-hoc signing is not Developer ID signing or notarization. Start with the published v0.4.7 artifact, verify its checksum and mounted app bundle, then verify normal quarantined launch separately, and do not strip quarantine or change macOS security settings to pass QA.
- **Live evidence:** The Mac reached WSL over Tailscale and SSH. Apresenta.AI and ADT Studio each served their dev UI, and the WSL disk/cache inventory returned results. That did not retest the candidate's in-app discovery, hot reload, notifications, or Windows hardware actions. The Tailscale endpoint is inside WSL, not native Windows.

## Feature checklist

### 1. Dev Preview
- **Available:** Discover supported Electron renderers in WSL (including opt-in headless projects), show project icon/name, Git branch or detached state, and port. Keep the project list inside Elsewhere; open each preview in a separate Mac window through SSH. This is renderer-only, not the project's Electron main process or preload.
- **Accept:** Open Apresenta.AI and ADT Studio together, edit each UI in turn and verify only its own window hot-reloads. An ordinary Vite server must not appear. Verify stale results and tunnels are cleared on disconnect or host switch. See [renderer setup](docs/DEV-PREVIEW.md).

- **Preflight:** For each WSL project, record checkout, branch and commit SHA, launch script/mode, and the actual IPv4 loopback port and owning process. A responding Vite port is not discovery proof. If a project is missing, first compare its checked-out script and running process with the detector contract above; don't assume a network or hot-reload failure.
- **Separate pending milestone:** A native Mac launcher that runs each trusted project's own Electron main/preload with an isolated data directory. Pilot with Apresenta.AI and verify a real native file-picker flow and per-project restarts before expanding to ADT Studio and Lip Reader. Renderer-only hot reload can pass without this milestone.

### 2. Weekly cleanup and user-approved maintenance
- **Available:** Read-only WSL capacity and estimates for npm, pip and node-gyp. Weekly notification/review is intended to open Cleanup; validate native delivery and the in-app fallback. The candidate adds bounded read-only `node_modules` inventory for explicitly configured project roots.
- **Available:** Cleaning the npm, pip and node-gyp download caches in WSL after you tick them and confirm. Each cache is emptied (folder kept) with the same home, symlink and mount checks as the scan, and skipped while a downloading npm/pip/node-gyp command runs. Verified on a throwaway WSL home; never run on a schedule. This does not delete project `node_modules`. Leave deletion unexercised on personal data during the live read-only pass.
- **Windows scope not covered in v0.4.5:** The weekly job reviews WSL caches without deleting anything. Windows' **Clear app cache** only clears Elsewhere’s own cache. Neither covers the original Windows temporary-file cleanup idea. If that scope is pursued, keep the weekly step read-only and require a separate confirmation for any removal.
- **Measurement QA:** WSL cleanup’s “Freed” number is a before/after cache-size estimate, not Windows free space. The current path can show `0 B` when a size check fails; use disposable fixtures to distinguish a confirmed zero from an unavailable measurement.
- **Pending:** Safe project dependency cleanup from the app. Report candidate size, age, lockfile and eligibility; age alone does not prove disuse. Do not delete whole project/worktree directories, Downloads, user data, or unverified paths.
- **Accept:** Show last scan and free space; clicking an alert opens the selected host's Cleanup view. Nothing is deleted on a schedule. Before any future live cleanup, show exact targets, require explicit confirmation, and skip active, stale, ambiguous or unsafe paths. Test cancel, host switching and concurrent work using disposable fixtures.
- **Separate experiment:** Candidate npm maintenance is off by default. `npm cache verify` can garbage-collect data and is not a read-only check. Keep it out of the live inventory pass. Report inventory, simulated confirmation and any independently authorized cache mutation separately. The last combined cache estimate was not a savings estimate.

### 3. OpenRGB
- **Available for validation:** Local Windows controls and an optional paired Mac control path, through the PC's existing SSH login by default (Tailscale Serve is optional). Elsewhere now loads OpenRGB profiles by name through OpenRGB's local SDK server, which works with OpenRGB 1.0 running as a service. Loading the real `off` and `warm orange` profiles through that server was checked on the PC; pairing, Off, Restore and Disconnect from the Mac over SSH were tested against a stand-in. Reselect the two named profiles when migrating from the old file-based settings. Existing profiles must not be overwritten. Durable pairing and the automatic away detection still need validation.
- **Accept:** Test Off and Restore against the configured profiles locally and from the paired Mac; reject unpaired, stale or wrong-host requests. For automatic off, opt in and let **Windows** decide: your Mac away from the home network (see Home/Away below), any mode except Game, and about ten minutes without local interaction. Game Mode, a paired Mac session and manual changes win; unknown presence makes no change. The chosen profile names are saved on the PC and checked against OpenRGB on every load. RGB never interrupts a build or changes power. See [OpenRGB setup](docs/OPENRGB.md).

- **Policy to reconcile before enabling automatic RGB:** The earlier Work-only requirement differs from [#25](https://github.com/Eliezir/elsewhere/pull/25): the current guard rejects Game but can allow an unknown PC mode. Unknown *presence* is a separate state and already blocks action. Keep automatic lighting off during live QA and cover Work, Game, and unknown mode separately in fixtures.

### 4. Wake
- **Available for validation:** Local Wake-on-LAN and separate SSH reconnection status. Alexa is the existing user-triggered path away from home; there is no verified always-on home relay.
- **Accept:** Distinguish “packet sent” from “PC reachable”; verify fresh SSH after wake, and clear state when switching hosts. Test Alexa separately from outside the home network. Do not claim unattended remote wake until an authorized relay works in practice. See [Wake setup](docs/wol/README.md).

### 5. Work Mode idle sleep
- **Available:** The Windows app sleeps the PC after 20 idle minutes in Work Mode, or only logs it. Off by default. The Mac shows when it is asleep. [Details](docs/WORK-MODE-IDLE-SLEEP.md). A real sleep and wake on the PC still has to be tested.
- **Accept:** No per-job arming and no dependence on the Mac staying online. Windows and WSL work must keep the PC awake after the Mac disconnects. Pending or unknown activity blocks sleep; any resumed work resets the timer. Sleep only after the chosen idle time, 20 minutes by default, of confirmed idle in Work Mode, with a fresh local recheck. Game Mode never auto-sleeps. Keep automation disabled until real Windows/WSL workload coverage and wake-from-sleep are validated. See [idle policy](docs/WORK-MODE-IDLE-SLEEP.md).

### 6. Home/Away (Mac on the home network)
- **Available for validation:** The phone sender was dropped. Windows Elsewhere detects home/away by looking up the Mac's `.local` name on the home network, and uses it only to turn the RGB off when you leave.
- **Accept:** Mac on the network shows home; Mac off the network shows away after about five minutes; lookup errors and stale results are unknown and change nothing. A sleeping Mac or Wi-Fi change can also cause misses, so this is network reachability, not physical presence or a power-policy signal. No location data. See [lights off when you leave](docs/OPENRGB.md#lights-off-when-you-leave).

## Handoff and release gates

1. Verify the published Mac installer first; test a side-by-side installation without overwriting the stable profile. Record the candidate SHA, installer verification and actual launch results.
2. Read `.nvmrc` and `package.json`; use the pinned pnpm and frozen lockfile. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and the desktop builds; run native packaging checks on macOS and Windows where applicable.
3. Validate SSH, two independent previews, disk inventory and notification behavior first. Keep real file deletion, sleep, and unattended automations disabled during the read-only pass. Use fixtures for risky paths, then do a coordinated hardware pass for Windows/OpenRGB, wake and away detection when authorized.
4. For each row, record **pass**, **fail**, **blocked** or **not run**, with build SHA, platform, and whether the result was simulated, CI, or live. One combined test report is preferred over asking the user to validate each feature separately. Do not call a feature ready merely because CI is green.
5. Use focused PRs, update this checklist as evidence changes, and cut a test release only after the install/launch gate passes. Do not publish or activate anything as part of a docs-only change.
