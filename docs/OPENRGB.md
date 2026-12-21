# PC lighting

On Windows, go to Settings → PC lighting. Save two profiles in your own copy of
OpenRGB: one that turns off the desired lights and one to restore them. Select
the installed `OpenRGB.exe` and both `.orp` files in Elsewhere, then use
**Lights Off** or **Restore**. Files must be on the Windows system drive and cannot be redirected links. Choices are
kept for the current Elsewhere session. Clearing setup cancels new requests
without changing the last lighting state.

Elsewhere uses OpenRGB's [existing profile flag](https://gitlab.com/CalcProgrammer1/OpenRGB/-/blob/652d1f606eae146bb1371876f52d61159b484946/cli.cpp)
with a literal native argument list. It does not elevate permissions, install a
driver, start a new OpenRGB network listener, or overwrite a profile. OpenRGB
finishing the request does not prove the hardware changed; validate both
profiles on the actual Windows PC before relying on them.

## Optional Mac control and Windows auto-off

Both are off by default. Enable pairing in Windows Settings → Private RGB
control. Elsewhere binds only to IPv4 loopback on port 43771. On the same
Windows PC, explicitly configure private [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)
to proxy to that loopback service; check `tailscale serve status` first, avoid
replacing another service, limit access to your Mac with your tailnet policy,
and **never use Funnel**. Use the Windows PC's HTTPS `*.ts.net` address in the
Mac's Settings → Windows PC lighting and paste the short-session pairing code.
Elsewhere does not change Tailscale settings. The pairing code must be kept
private, and **Revoke pairing** immediately invalidates it and stops the listener.
Remote requests are allowed in confirmed Windows Work Mode only. Both windows
must run Elsewhere to establish a pairing; they do not need to stay visible.
Mac pairing is separate from SSH and is held only for the selected Windows PC
profile. Switching profiles forgets the old Mac pairing and stops its
heartbeats without reporting a graceful disconnect. The old PC does not gain
permission to change its lights from a profile switch. An already sent
lighting request cannot be undone by switching profiles.

Auto-off is a separate opt-in on Windows. It requires Work Mode, confirmed
idle input for ten minutes on Windows, and an authenticated close of the Mac
client session. A missing heartbeat, abrupt network loss, app crash, Windows
suspend/resume or unknown mode is not a disconnect confirmation. A graceful
client disconnect must reach the relay; if the laptop sleeps before the
message gets through, automation stays blocked. A normal Elsewhere quit waits
up to two seconds for Windows to acknowledge disconnect; force quit or a
timeout still do not count as proof. Closing the app window while Elsewhere
is configured to stay in the background keeps the Mac session connected. If
heartbeat confirmation is lost, the Mac can explicitly reconnect with the
current in-memory pairing code or forget it. This signal represents the
paired Elsewhere Mac session, not all SSH or Tailscale connections or physical
location. Windows makes the decision and does not depend on live Mac polling
once it has a confirmed disconnect. Auto-off sends one OpenRGB request per
disconnected session, never restores automatically, and has no effect on PC
power or running jobs. Manual actions pause automation until explicitly
released. Restarting Elsewhere clears pairing and turns automation off.
