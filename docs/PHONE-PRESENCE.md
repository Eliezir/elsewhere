# Home / Away on this Windows PC

Elsewhere can receive a coarse Home/Away/Unknown signal directly on Windows while the Mac is closed. It is off by default. In **Settings → Home / Away on this PC**, choose a temporary manual override, or opt in to phone reports. Manual overrides expire after four hours, or sooner on app restart or PC suspend. They do not require a phone.

**Presence is advisory.** The preview suggests 30 minutes at Home or 10 Away and no suggestion with Unknown. It never changes the Work Mode five-minute rule or authorizes suspension, shutdown, or a light change. A phone can be left at home; phone presence is not evidence that someone is at the PC, that its work is finished, or that the user is authorized to act.

## Pair Android

Use the repository’s Android sender below or an automation you already have.

1. In Elsewhere on Windows, enable the local phone receiver and take note of the native warning when you copy the pairing key. Put it in a private configuration on your Android phone; don't paste it into chats, URLs, screenshots, logs or exported automation profiles. You can revoke it from Settings at any time. The pairing and key are session-only; after quitting or restarting Elsewhere, enable reports and pair again.
2. The listener is bound to `127.0.0.1:47942` on **Windows**, not in WSL. It does not publish anything to your network. For a remote phone, an owner-managed private HTTPS proxy is required. For example, on the same Windows Tailscale node, configure [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) to this loopback listener and restrict access to the phone using your tailnet policy. Do not use Tailscale Funnel, a public endpoint, plain HTTP over the network, or a client that accepts invalid certificates. No configuration is made by Elsewhere. Tailscale running only inside WSL does not expose the Windows loopback listener. Establish and verify a private Windows-side HTTPS route before counting on phone reports; if you do not have one, use the manual override.

### Android sender with Termux

Install [Termux](https://github.com/termux/termux-app#installation) and [Termux:API](https://github.com/termux/termux-api) from the **same distribution source**. In Termux install its `python` and `termux-api` packages. Allow the Termux:API app to use precise location only if you want phone reports. The [location command](https://github.com/termux/termux-api/blob/master/app/src/main/java/com/termux/api/apis/LocationAPI.java) may require background location permission on newer Android versions. If you prefer not to grant it, keep using the manual control on Windows.

Copy [`phone_presence.py`](../scripts/phone-presence/phone_presence.py) to Termux and run these commands:

```sh
python phone_presence.py set-home
python phone_presence.py run --once
python phone_presence.py run
```

Run `set-home` while at home; it saves one reference in Termux's private settings directory on the phone, without an address lookup or history. A new reference replaces the previous one. Then use `run --once` and enter your **private** Windows Tailscale HTTPS URL and the current pairing key in the prompt. A successful request does not prove the phone found a reliable fix: check the state in Elsewhere. Once paired, regular `run` takes a fresh fix about once a minute while Android lets the process run. No Android service, startup job, background permissions or battery settings are configured by the script. Press Ctrl+C to stop. To remove the on-phone reference, run `python phone_presence.py forget-home`.

The sender classifies on the phone with different Home and Away boundaries. An imprecise or stale fix, a reporting failure, or a reading between the boundaries does not become Away. Only `home`, `away`, or `unknown` and a conservatively aged observation timestamp are sent. The key is never put on disk, in the URL or in the terminal output. Run from an interactive Termux session and don't put the key in a script.

### Bring your own automation

For [Tasker](https://tasker.joaoapps.com/userguide/en/help/ah_get_current_location.html) or another tool, classify a **fresh positive fix** locally. Never report Away based on disconnected Wi-Fi, a stopped app, missing GPS, or no reply, and never renew stale evidence with a new timestamp. Use a private HTTPS POST to `/v1/presence`, with `Content-Type: application/json` and `Authorization: Bearer <pairing-key>`. The exact body is `{"state":"home","observedAtMs":1730000000000}`, with the GPS observation's actual Unix timestamp in milliseconds. May also use `away` or `unknown`. Disable redirects and verbose logging, require valid certificates, and renew with new evidence about once a minute. A successful report returns an empty `204`; rejected requests do not expose the prior state.

If Android delays background work, the phone is offline, or reports stop, Elsewhere safely falls back to Unknown after at most three minutes. PC suspend/resume also clears the state. Elsewhere keeps the latest report and pairing key in memory. Windows keeps no location, key, or opt-in file after quit; only the Android Home reference stays on the phone until you replace or delete it. To disconnect the phone, use **Turn off and revoke key** and remove your private proxy route if you set one up. Pair again only with a new key.

No APK is bundled. The Windows receiver, key lifecycle, sender policy and advisory behavior have automated fixtures. Confirm real Android permissions and background delivery, Windows desktop behavior, and private HTTPS routing together before relying on live presence. See the [PC automation acceptance checklist](PC-AUTOMATION-ACCEPTANCE.md).


## Acceptance checks for the optional Android route

- Before adding any route, confirm the receiver runs only when deliberately enabled on Windows. The app should show a waiting state, not claim the phone is connected. Confirm manual overrides still work without a phone and have no hardware effects.
- With a separately approved Windows-side private HTTPS route, test a fresh report from the intended Android device while the Mac is closed. Keep TLS verification and tailnet access restrictions on. Test that a device outside the permitted scope cannot report. Never send the key, URL, or location evidence into logs or screenshots.
- In Windows Settings, exercise fresh Home/Away, an explicitly Unknown report, and expiry when the sender stops. Expiry must discard the old report; an enabled but unreachable listener must never imply Away. A manual override remains independent of phone freshness. Suggested waits are still previews; no setting, power, or RGB action should occur.
- Stop Android reporting in the background long enough to expire a lease, then resume. Test graceful stop, loss of connectivity, screen-lock behavior, and Windows suspend/resume on the actual supported devices; Android background delivery is not guaranteed. Revoking the key or restarting Elsewhere must invalidate prior pairing and old copy approvals. Nothing in these checks requires enabling automatic power behavior.
