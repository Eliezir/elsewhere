# PC lighting

On Windows, go to Settings → PC lighting. Save two profiles in OpenRGB: one
that turns off the lights and your normal look to restore them. Elsewhere reads
the profile list from OpenRGB's own SDK server on `127.0.0.1:6742`; pick the
**Lights off profile** and the **Lights on profile** from the lists, then use
the **Lights** switch. OpenRGB can't report how the lights are, so the switch
shows the last request, also when it came from the Mac or the phone. The two must be different. The names are saved on
the PC and checked against OpenRGB again every time a profile is loaded, so a
renamed or deleted profile is reported instead of loading something else.
Clearing setup cancels new requests without changing the last lighting state.

OpenRGB has to be running with its SDK server on. OpenRGB 1.0 installed as a
Windows service does this by default. With the desktop app, turn on the server
in OpenRGB's **SDK Server** tab or start it with `--server`. Elsewhere only
connects to that loopback port. It never starts OpenRGB, changes its settings,
opens a network listener of its own for OpenRGB, or saves or overwrites a
profile. A loaded profile does not prove the hardware changed; check the lights
on the PC.

## Optional Mac control

Off by default. Enable pairing in Windows Settings → Private RGB
control. Elsewhere binds only to IPv4 loopback on port 43771.

**Through SSH (default).** The Mac reuses the selected PC profile's SSH login.
Each request runs Windows' own `curl.exe` from WSL and posts to the Windows
loopback relay, so nothing new listens on the network and no Tailscale setup is
needed. It requires WSL interop (`/mnt/c/Windows/System32/curl.exe`) and the
Windows Elsewhere app running as the same Windows user. In the Mac's Settings →
Windows PC lighting, keep **Through SSH**, paste the pairing code and choose
**Connect**. The code travels to Windows on the SSH channel's standard input as
a request header; it is never put on a command line.

**Tailscale Serve address (optional).** On the same Windows PC, explicitly
configure private [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)
to proxy to that loopback service; check `tailscale serve status` first, avoid
replacing another service, limit access to your Mac with your tailnet policy,
and **never use Funnel**. Choose **Tailscale Serve address** and use the Windows
PC's HTTPS `*.ts.net` address.
Elsewhere does not change Tailscale settings. The pairing code must be kept
private, and **Revoke pairing** immediately invalidates it and stops the listener.
The pairing survives restarts on both sides until you revoke it, forget it on the
Mac, or change or clear the profiles on Windows. Windows stores the code encrypted for your
Windows user; the Mac keeps it in a file only your user can read. After a restart
the Mac opens a session only when you use the lights, so a saved pairing alone
never counts as someone using them.
Remote requests are allowed in confirmed Windows Work Mode only. Both windows
must run Elsewhere to establish a pairing; they do not need to stay visible.
Mac pairing is separate from the SSH login and is held only for the selected Windows PC
profile. Switching profiles leaves the old PC's pairing saved but stops its
heartbeats without reporting a graceful disconnect. The old PC does not gain
permission to change its lights from a profile switch. An already sent
lighting request cannot be undone by switching profiles.

## From the Android app

The Android app shows **Off** and **On** for the same two profiles, once they
are chosen here and Elsewhere is open on Windows. The phone never talks to
Windows: it asks the [phone server](MOBILE.md) in WSL, which uses Windows' own
`curl.exe` to reach the loopback relay on port 43771.

Each time Elsewhere starts on Windows it makes a new key and, if WSL is already
running, saves it in WSL as `~/.vmc/lights-key`, readable only by your WSL user.
It never starts WSL for this, and tries again until it works. The key only reads the state and switches between
the two profiles. It is separate from Mac pairing, so pairing or revoking a Mac
doesn't change it. As with a Mac, it works in Work Mode only and counts as a
change made by hand.

The app shows what it last asked for, not what the hardware did.

## Lights off when you leave

Off by default. In Windows Settings → PC lighting, enter your Mac's local
hostname (System Settings → General → Sharing → Local hostname on the Mac) and
turn on **Turn lights off when I'm away**. Elsewhere on Windows looks up
`<name>.local` once a minute. Multicast DNS answers only come from the home
network, never over Tailscale, so the Mac counts as **home** while it answers
and **away** after five minutes of lookups that find nobody. A lookup error, a
result older than three minutes, or the PC waking from sleep means **unknown**,
which never changes the lights.

The PC sends Lights Off when all of these hold: the Mac is away, nobody has
used Windows for ten minutes, the PC is not in Game Mode, and no paired Mac is
controlling the lights. It sends one request per time you leave and never
restores automatically. Turning the lights on or off by hand holds that choice
until the next time you leave. A sleeping Mac may stop answering and count as
away, which only matters if nobody is using the PC either. Keep Elsewhere
running on the PC (Start at login) for this to work. It has no effect on PC
power or running jobs.
