# Automatic sleep in Work Mode

The Elsewhere app on Windows puts the PC to sleep when nothing is running, even with the Mac closed. It is off by default: **Settings → PC & Peripherals → PC mode and sleep** on the PC.

- **Off:** never sleeps on its own.
- **Only log:** runs every check and records when it would have slept. Start here.
- **Sleep:** sleeps after the idle time (20 minutes by default) and a one-minute warning. Moving the mouse or pressing a key cancels it.

Every 30 seconds it checks the following. Any "yes", or anything it can't read, restarts the wait:

| Keeps the PC awake | How it is read |
| --- | --- |
| Not in Work Mode | The mode saved on this PC |
| Keyboard or mouse input | Windows idle time |
| An agent working | A Claude or Codex session file written in the last 2 minutes |
| A build or test | Process names in WSL |
| Load in WSL | 0.8 processor cores or more since the last check |
| Load on Windows | 15% of the processors or more |
| Video, a call or a game | An app is keeping the screen on (checked in the last 5 minutes of the wait) |

With more than one WSL distribution running, work in any of them counts. A stopped one is never started.

Open SSH sessions and idle dev servers don't count. Neither do Windows requests that only keep the system on, because some drivers hold one all the time. A quiet download may therefore be interrupted.

The checks run again right before sleep. After waking, a full wait starts over, and Elsewhere asks Windows to stay awake that long, because Windows otherwise returns a PC woken over the network to sleep after about two minutes.

## What the Mac shows

The Windows app writes its status to `~/.vmc/auto-sleep.json` in WSL, and the Mac reads it with its regular connection check.

- **Going to sleep…** during the warning.
- **Asleep since …** when the PC stops answering after its countdown, or after you asked for sleep from the Mac.
- **Probably asleep** when the Mac missed the countdown, for example with the lid closed: automatic sleep was on, enough time passed, and Tailscale reports the PC offline.
- **No response** in every other case.

Waking is separate: see [Wake-on-LAN and Alexa](wol/README.md).

## Test it

1. Choose **Only log** for a day or two and compare "Would have gone to sleep" with what you were doing.
2. Check that the PC wakes: put it to sleep from **Home → Power** on the Mac, wait two minutes, then run your wake routine. Leave the PC alone for five minutes to confirm that it stays awake.
3. Choose **Sleep**.

# Earlier read-only diagnostics

These command-line checks predate automatic sleep and never change power.

### Read-only Windows diagnostic command

From `apps/desktop` after building, launch `pnpm exec electron . --work-mode-diagnostic` from a Windows terminal. The diagnostic path prints one JSON object and exits before normal app setup, background watchers, or SSH. It reports three coarse facts only: whether a bounded versioned record `work-mode-v1.json` in Electron's local user data exists and parses, whether Windows reported recent input in this session, and whether the read-only WSL running-distro listing returned entries. It keeps names, record contents and diagnostic errors out of the report.

### Watch the Windows-local dry run

From `apps/desktop` after building on Windows, run `pnpm exec electron . --work-mode-watch`. It reads the validated local Work/Game/Unknown selection, Windows session input, and the running-distro inventory about every five seconds. It reports only changed coarse status lines to stdout; Ctrl+C stops it. This is an opt-in foreground diagnostic, not a background install, scheduled task, or normal startup behavior. It needs neither the Mac nor Tailscale, and doesn't start WSL distributions.

Suspend/resume invalidates the current collection and clears the policy window. Mode changes are re-read each time. Recent input can veto sleep; idle/locked input cannot establish that Windows workloads are quiet. Likewise, empty, non-empty or missing distro-list output does not prove WSL work is continuously idle. This watch therefore only reports holds today, including in Work Mode, and has no power action. It is a native integration checkpoint, not authorization to activate automation.
