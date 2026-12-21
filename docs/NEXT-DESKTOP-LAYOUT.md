# Proposed desktop layout: projects and cleanup first

This is a proposal, not a redesign of the current desktop app. The overnight build
removes the Worktrees section from the desktop and leaves checkouts and Git
relationships intact. Other controls remain available.

## Navigation

- **Home**: a compact host/connection strip, then two useful sections.
- **Dev Preview**: the project gallery with scanning and per-project actions.
- **Cleanup**: available space, last review, candidates and a preview before any
  supported cleanup action. Distinguish WSL storage from local Elsewhere storage.
- **Settings**: host setup, power policy, RGB (including lights off when away) and Wake.

## Home composition

Put Dev Preview on the left at roughly two-thirds width and Cleanup on the
right. At narrow window sizes, use a single column with the same reading order.
Use a single window background, with subtle translucent cards and accessible
contrast. Avoid a card for every setting.

Each project tile uses a locally derived icon with initials as a fallback,
the project name, actual Git branch (or short detached commit), and port.
An optional thumbnail should be an explicit local preference and never be
retrieved silently from remote project assets. Click **Open preview** to open
that renderer in its own Mac window; keep the gallery visible and preserve the
other preview windows. This does not load the project's Electron main process
or preload on the Mac.

The Cleanup card leads with free space and what that number measures. Show when
the last review ran, a separate list of known candidates, and which actions are
review-only. A supported cleanup asks for explicit confirmation and reports the
measured result. No weekly timer performs deletion.

Connection, Work/Game, Wake and RGB should stay in the small host strip or
inside their settings sections, except when an issue requires action.

## Combined hardware validation after internal checks

1. Connect the Mac to the Windows WSL host over Tailscale; list two development
   servers at once. Check their branch badges and separate windows. Make a
   clearly reversible UI change in one project and verify that only its window
   updates, then repeat for the other.
2. Review Storage on Windows without approving deletion of project data. Try
   cancel/confirm only on the app-owned HTTP cache and compare measured bytes.
   Check that WSL candidates remain read-only and free-space labels are correct.
3. Verify the existing Alexa routine with a local recovery route and confirm
   SSH reconnects. Verify OpenRGB on actual hardware only with selected Off and
   Restore profiles. Confirm the UI leaves lights unchanged when the relay signal
   is unknown or Game Mode is active.
4. Take the Mac off the home network and confirm the PC lighting card shows it
   away after about five minutes, without any location data. Inspect sleep readiness
   while the PC is working and while signals are missing. A quiet check does not
   authorize real suspension.
