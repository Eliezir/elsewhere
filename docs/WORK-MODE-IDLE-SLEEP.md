# Work Mode idle sleep: host policy seam

Target behavior: a Windows-host runner checks activity even with Elsewhere on the Mac closed. Work Mode is the only mode eligible for sleep after five continuously verified idle minutes. Game Mode and uncertain evidence keep the PC awake. There is no per-task setup and no automatic shutdown. Mac/Tailscale connectivity is deliberately not an idle signal: losing the connection cannot permit sleep, and a quiet connected Mac does not in itself prove the host is busy. Track the actual Windows and WSL work locally. This policy does not make jobs survive remote disconnects; whether a job survives depends on how it was launched.

The policy in `packages/shared/src/workModeIdle.ts` is not installed or called by a production runner. The existing idle watcher is unchanged and is **not** an implementation of these protections. Do not configure that watcher as a substitute for this policy. The present Gaming Mode action stops WSL; an absent WSL process does not prove Game Mode or Work Mode.

Before wiring up host control:

1. Make explicit Work/Game state durable on Windows. Mark a transition or unavailable state unknown until committed. Do not derive mode from connectivity, WSL presence, or an open Mac client.
2. Collect independent Windows and WSL workload evidence locally. Windows input-idle alone does not establish that games, background jobs, or remote work are idle. A missing capability or unreadable/absent source must report unknown, not idle. Include monotonic sample timestamps and a verified time since each signal last changed so activity between polls breaks continuity. Process names, quiet load, or recent agent-file writes alone are not sufficient.
3. Start a new epoch on host-runner start, boot, and resume. Poll within the documented freshness/gap limits. Keep the timer in memory; never restore elapsed time from disk or from before sleep.
4. After the five-minute decision, collect all three signals again and evaluate immediately before any eventual sleep call. Protect recheck-to-action against concurrent mode or activity changes. Never call a shutdown API. No OS action is present in this change.
5. Test in a real Windows session with Game Mode, active gameplay, WSL builds, remote use, resume and working Alexa wake before considering activation. Fixture tests validate policy only.

Keep the WSL storage preview and the existing read-only idle preview separate from this future host runner.

## Dry-run integration and the smallest native validation

`createWorkModeIdleDryRun` wraps the evaluator for a future PC-local caller. Give it a Windows-local monotonic clock and async evidence collector, and drive `sample()` about every five seconds. It returns only in-memory diagnostics (even “sleep-eligible” means **would sleep**). It accepts no action callback, starts no interval or service, and stores no history. The caller must call `reset()` upon mode transitions/resume; `stop()` invalidates pending reads. The evaluator timestamps processing after collection so a slow provider cannot make its old data look new.

**Mode needs a real authority.** The current [Gaming Mode implementation](../apps/desktop/src/main/services/pcMode.ts) checks some WSL work, then starts a detached WSL stop operation. There is no matching explicit, authoritative Work Mode transition. A future Windows-native holder should default missing/invalid state to Unknown, publish an atomic Transitioning/Unknown state before attempting either action, and only publish Game or Work once that mode's host transition succeeds. If a transition fails, remain Unknown; an old record or a new SSH connection must never restore Work eligibility. Mode change must invalidate an in-flight idle collection and any potential final recheck. Keep a synchronized mode epoch and validate runtime state at startup before reusing a desktop preference.

**Activity is not a single signal.** [Windows last-input time](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getlastinputinfo) is scoped to the calling session, and [power requests](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/powercfg-command-line-options) are blockers, not an exhaustive Windows activity list. A service in a different Windows session may not see interactive input. Use a local interactive probe plus independently verified workload/session coverage; unknown has to block. [Checking running WSL distributions](https://learn.microsoft.com/en-us/windows/wsl/basic-commands#list-installed-linux-distributions) can tell you what to inspect, not whether a job is idle. Do not start stopped distributions just to probe. An idle or absent SSH connection is not a workload signal. Do not infer idle from no power requests, no known process name, or no recent agent writes.

When native validation is available, run a dry-run build **on Windows** with no auto-start and no sleep action, and record only mode, coarse state and elapsed time:

1. Start in Work Mode, run a known long WSL build and disconnect the Mac/Tailscale client. Expect hold while the build runs; if the build was not detached and stops on disconnect, record the termination separately, not as successful remote-job persistence.
2. With known Windows activity (local input, a game, an RDP session, or a background job), and again with one telemetry source disabled, require a busy or unknown hold. If any case reports idle, stop and fix coverage. Test each type separately.
3. Transition explicitly into Game Mode and leave the machine untouched for over five minutes. Also test a failed transition and a Windows restart or sleep/resume. Game must never produce eligibility; uncertain mode holds; resume starts a fresh window.
4. Back in confirmed Work Mode, stop activity without reconnecting the Mac. In dry run only, verify that five continuously observed minutes followed by a new final recheck are needed for eligibility. Start work during minute five and again just before the final recheck; both must reset the window. Keep Alexa wake unchanged. Test actual suspend/resume separately only after explicit authorization and a confirmed wake path.

### Read-only Windows diagnostic command

From `apps/desktop` after building, launch `pnpm exec electron . --work-mode-diagnostic` from a Windows terminal. The diagnostic path prints one JSON object and exits before normal app setup, background watchers, or SSH. It reports three coarse facts only: whether a bounded versioned record `work-mode-v1.json` in Electron's local user data exists and parses, whether Windows reported recent input in this session, and whether the read-only WSL running-distro listing returned entries. It keeps names, record contents and diagnostic errors out of the report.

Settings → Operating mode on this Windows PC saves a versioned local selection with `local-user-selection` provenance and the selection time. It defaults to Unknown without a verified record; a saved mode survives app and PC restarts, but elapsed idle time never does. This is authority for the user’s selected local mode, not for activity continuity or eligibility. The one-shot diagnostic still treats a Work record as **unverified for sleep** and uses Game only as a conservative veto. The existing Gaming control's asynchronous “started” acknowledgment and connection-based renderer label cannot safely publish success or restore Work on boot. The Windows setting does not run or track the older Mac Gaming Mode action, and neither path authorizes sleep. Native validation of reconciliation between operating-mode controls and full workload coverage remains required before further integration. The command and native adapters have not been run on a live Windows PC in this change.

### Watch the Windows-local dry run

From `apps/desktop` after building on Windows, run `pnpm exec electron . --work-mode-watch`. It reads the validated local Work/Game/Unknown selection, Windows session input, and the running-distro inventory about every five seconds. It reports only changed coarse status lines to stdout; Ctrl+C stops it. This is an opt-in foreground diagnostic, not a background install, scheduled task, or normal startup behavior. It needs neither the Mac nor Tailscale, and doesn't start WSL distributions.

Suspend/resume invalidates the current collection and clears the policy window. Mode changes are re-read each time. Recent input can veto sleep; idle/locked input cannot establish that Windows workloads are quiet. Likewise, empty, non-empty or missing distro-list output does not prove WSL work is continuously idle. This watch therefore only reports holds today, including in Work Mode, and has no power action. It is a native integration checkpoint, not authorization to activate automation.

### Guard for a future native suspend adapter

The shared suspend gate is intentionally not connected to the foreground diagnostic,
normal app startup, or any Windows power API. It requires an independent fresh final
sample and fails closed if no adapter is supplied. At the native action boundary,
the adapter must verify that the same Windows mode and Windows/WSL workload
revisions still hold and then consume the gate's synchronous, single-use approval.
It must never queue a detached suspend afterward. A mode transition or resume
invalidates in-flight decisions; an ambiguous attempt is not retried by the runner.
The Windows input and WSL inventory sources above do not qualify as this adapter.

On Windows, the opt-in watch now also reads `powercfg /requests` for a
machine-local workload veto, even when the Mac is disconnected and the Windows
session has no recent input. The watch logs only a coarse result
(`activity-requested`, `no-requests-reported`, or `unavailable`). It doesn't log
app names or run the command elevated. Unrecognized locale, permission errors,
and timeouts are unavailable; absence of requests is not permission to suspend.
Non-participating Windows jobs and WSL tasks still need authoritative coverage.
The watch runs the shared suspend gate unarmed, with no native action adapter.

### Check the current blockers in Windows Settings

In **Settings → Operating mode on this Windows PC**, choose **Check sleep blockers**.
This reads the local mode, Windows input, the machine's current power requests and
the running WSL distribution inventory. It shows coarse results and the blockers associated with them. The app re-reads
the local mode around the activity probes, rejects a changed Work selection,
and excludes evidence older than ten seconds. A new Game selection is still a veto.
The foreground watch uses the same diagnostics. A positive
Windows signal can explain why the PC should stay awake. A quiet response, a
stopped distribution, or missing information cannot prove the workload is idle.
The result is one snapshot, not a continuous timer, and closing Settings clears
it. Rechecking does not alter Windows settings or check the Alexa wake path.
Automatic sleep remains off.

## What still blocks testable automatic sleep

The packaged diagnostic can be tested without waiting five minutes or changing power.
It never presents an idle countdown: Windows background-job coverage and Linux
workload coverage are both unverified. The existing five-minute policy accepts only
a continuous, fresh idle signal from each source. Two quiet snapshots, an empty WSL
inventory, or lack of a Mac connection do not start that clock.

A later native test must establish coverage independently on Windows and WSL, including
jobs that stay detached while the client is offline. For example, work represented by
a supported native sleep-inhibitor contract may supply a veto, but unregistered work
still needs coverage or must hold. There must also be a supported action-boundary
recheck and a separate working wake/resume test. Until those are available there is
no sleep command, startup agent, or alternative shutdown path to enable.
