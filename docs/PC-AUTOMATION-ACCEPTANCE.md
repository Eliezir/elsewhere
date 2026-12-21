# PC automations: combined acceptance

Automated tests and the Windows CI build are internal checks, not evidence that a
particular PC sleeps, wakes, or changes lighting. Never connect to a user's PC
or activate these features as part of CI. Run the owner-facing checks together
only after the implementation and defaults have passed internal review.

| Feature | Required internal evidence | Required native evidence |
| --- | --- | --- |
| Weekly storage | Weekly, opt-in read-only report; notification opens review. Only explicitly confirmed and independently safe deletion is actionable. Test stale selections, active writers, unknown safety, and path changes. | The report identifies a real allowed candidate and never deletes automatically. Use a disposable fixture for the first confirmed deletion. |
| RGB | Game Mode or an unknown session blocks automatic changes. Manual Off/Restore takes precedence; profiles are not overwritten. | On Windows with OpenRGB configured, verify actual lights, restoration and local override. Keep a WSL job running while changing the lights. |
| Remote wake | Distinguish sending a request from a fresh connection to the intended host. After one explicit LAN request, check SSH for up to a minute only if a packet was sent; cancel or switch hosts without reporting a late result. Alexa confirmation never sends a packet. No secrets exposed and no claim that an offline PC can relay its own magic packet. | With a local recovery option, wake via the configured Alexa or supported relay from outside the home network and verify fresh SSH from the Mac. |
| Work Mode sleep | Five verified idle minutes, a fresh final recheck, and independent Windows/WSL workload evidence. Unknown, resumed work, Game Mode and new epochs must prevent sleep. A Mac disconnect is not a workload transition. | Start with the native watcher in reporting mode; confirm the hold through a real detached job. Authorize a controlled suspend separately only once the wake/reconnect path is proven. |
| Home/Away | Opt-in, no location history, clear unknown/stale handling, manual control precedence. A missing signal is not evidence that the owner left. Presence cannot override workload or Game Mode vetoes. | See [Android signal validation](#android-signal-validation). |

No destructive, power, or RGB action should run during the combined smoke test
unless the operator explicitly selects that action against disposable data or
the test device. If a capability cannot be validated, label it unavailable
rather than treating it as a successful test.

### Android signal validation

- In a signed-in Windows test session, confirm Home/Away starts Unknown and the phone receiver is disabled. Set a manual Home, Away and Unknown, then clear the override. Confirm the 30/10 minute suggestions are previews only.
- With optional private HTTPS configured by the owner on the Windows node (no public proxy), pair an Android sender. Test a fresh Home fix and a genuinely far-away fix with the Mac disconnected. Confirm that a weak or stale GPS fix is not treated as Away.
- Test one fresh report with the Android display off and record whether Android kept its process alive. Stop the sender or remove permission and verify Unknown within three minutes without any power action.
- On Windows, revoke the pairing key and check that the old sender receives 401 if a new key is enabled. Check that restarting Elsewhere cannot reactivate the old pairing.
- The session-only phone signal and manual preview must never bypass Work/Game or workload checks, and must never invoke a power action in this feature.
