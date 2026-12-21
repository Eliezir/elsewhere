# PC lighting

On Windows, go to Settings → PC lighting. Save two profiles in your own copy of
OpenRGB: one that turns off the desired lights and one to restore them. Select
the installed `OpenRGB.exe` and both `.orp` files in Elsewhere, then use
**Lights Off** or **Restore**. Files must be on the Windows system drive and cannot be redirected links. Choices are
saved on the PC and checked again each time Elsewhere starts; a file that moved
or became a link is dropped. Clearing setup cancels new requests without
changing the last lighting state.

Elsewhere uses OpenRGB's [existing profile flag](https://gitlab.com/CalcProgrammer1/OpenRGB/-/blob/652d1f606eae146bb1371876f52d61159b484946/cli.cpp)
with a literal native argument list. It does not elevate permissions, install a
driver, start a new OpenRGB network listener, or overwrite a profile. OpenRGB
finishing the request does not prove the hardware changed; validate both
profiles on the actual Windows PC before relying on them.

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
Remote requests are allowed in confirmed Windows Work Mode only. Both windows
must run Elsewhere to establish a pairing; they do not need to stay visible.
Mac pairing is separate from the SSH login and is held only for the selected Windows PC
profile. Switching profiles forgets the old Mac pairing and stops its
heartbeats without reporting a graceful disconnect. The old PC does not gain
permission to change its lights from a profile switch. An already sent
lighting request cannot be undone by switching profiles.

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
