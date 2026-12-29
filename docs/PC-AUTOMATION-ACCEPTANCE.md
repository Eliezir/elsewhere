# PC automations: combined acceptance

Automated tests and the Windows CI build are internal checks, not evidence that a
particular PC sleeps, wakes, or changes lighting. Never connect to a user's PC
or activate these features as part of CI. Run the owner-facing checks together
only after the implementation and defaults have passed internal review.

| Feature | Required internal evidence | Required native evidence |
| --- | --- | --- |
| Weekly storage | Weekly, opt-in read-only report; notification opens review. Only explicitly confirmed and independently safe deletion is actionable. Test stale selections, active writers, unknown safety, and path changes. | The report identifies a real allowed candidate and never deletes automatically. Use a disposable fixture for the first confirmed deletion. |
| RGB | Game Mode or an unknown session blocks automatic changes. Manual Off/Restore takes precedence; profiles are not overwritten. | On Windows with OpenRGB configured, verify actual lights, restoration and local override. Keep a WSL job running while changing the lights. |
| Remote wake | Distinguish sending a request from a fresh connection to the intended host. After one press, check SSH for up to three minutes only if a request went out; cancel or switch hosts without reporting a late result. Alexa's problem is shown even when the local packet was sent. No secrets exposed and no claim that an offline PC can relay its own magic packet. | With a local recovery option, wake via the configured Alexa or supported relay from outside the home network and verify fresh SSH from the Mac. |
| Work Mode sleep | Five verified idle minutes, a fresh final recheck, and independent Windows/WSL workload evidence. Unknown, resumed work, Game Mode and new epochs must prevent sleep. A Mac disconnect is not a workload transition. | Start with the native watcher in reporting mode; confirm the hold through a real detached job. Authorize a controlled suspend separately only once the wake/reconnect path is proven. |
| Lights off when away | Opt-in. Away only after five minutes of the Mac missing from the home network; lookup errors and stale results are unknown. Game Mode, a paired Mac session and manual changes win. No location data. | See [Away validation](#away-validation). |

No destructive, power, or RGB action should run during the combined smoke test
unless the operator explicitly selects that action against disposable data or
the test device. If a capability cannot be validated, label it unavailable
rather than treating it as a successful test.

### Away validation

- In a signed-in Windows session, save the Mac's local name and turn on lights off when away. Confirm the card shows the Mac as home while it is on the home network.
- Take the Mac off the network (Wi-Fi off). Confirm it shows away after about five minutes and that Lights Off is sent only after ten minutes without Windows input. Touch the PC during the wait and confirm the timer restarts.
- Repeat in Game Mode and confirm nothing changes. Restore the lights by hand while away and confirm they stay on until the Mac comes home and leaves again.
- Enter a name that does not exist and confirm it shows away only after five minutes, and that a lookup error shows unknown without changing the lights.
