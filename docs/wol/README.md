# Wake-on-LAN for the WSL PC

Do it in this order, once, when you are at the PC. Waking from sleep usually needs only the Windows part. Turning on after a shutdown needs the BIOS part too.

PC facts found earlier: adapter `Ethernet 2` (Realtek 2.5GbE), MAC shown by `Get-NetAdapter`, Fast Startup was on, S3 standby is available.

## 1. Windows

1. Open PowerShell as administrator.
2. Look first, change nothing: `powershell -ExecutionPolicy Bypass -File enable-wol.ps1`
3. If the numbers look right: `powershell -ExecutionPolicy Bypass -File enable-wol.ps1 -Apply`

The script turns on magic-packet wake (no pattern wake, so random traffic can't wake it), turns off the energy-saving Ethernet modes, and turns off Fast Startup. It leaves hibernation itself alone.

## 2. BIOS

- Enable Wake on LAN (often "PCI-E wake" or "Power on by PCI-E").
- Turn off ErP / EuP Ready. It cuts power to the network card when the PC is off.

## 3. Wake from any network

A sleeping PC can't hear anything from outside its own network, so something at home has to wake it. Use a home helper, Alexa, or both. With both, Elsewhere asks both every time.

### With a home helper

Another Mac or Windows computer that stays on at home and runs Elsewhere: an old laptop or a mini PC, for example. It can't be the PC itself, and its own WSL doesn't count either, because it sleeps with the PC.

1. On that computer, install Elsewhere and Tailscale, and sign in to the same Tailscale account as your phone.
2. Open **Settings → PC & Peripherals → Home helper**, write the MAC address of the PC to wake and press **Turn on**. If Elsewhere there is connected to the PC and the PC is on, **Find it** fills in the address. Turning it on sends the wake packet once. If macOS asks whether Elsewhere may find devices on your local network, allow it, or the packet can't go out.
3. On the phone: **Settings → Wake the PC → Home helper**, then scan the code from **Show code**.
4. On another computer: **Settings → Connection → Manage computers → Wake with a home helper**, then paste the link from **Copy link**.

What to know:

- The helper only helps while it's awake with Elsewhere running. It keeps itself awake while it's plugged in and opens Elsewhere when you sign in, but closing a laptop's lid still puts it to sleep. After a power cut, someone has to turn it on and sign in, unless you set it to do that by itself.
- The phone reaches the helper over Tailscale, so Tailscale has to be on in both.
- It listens on port 47617 of its Tailscale address only, not on your home network. It answers two requests, "which PC do you wake?" and "wake it", and only with the code. A request can't choose another PC.
- The code is in `home-helper.json` in the app's data folder, readable only by you. **New code** shuts out every device set up before. The other computers keep the link in `wake-helpers.json`, and the phone in its secure storage.
- If a cable connects the helper and the PC to the same router, it's more reliable. A guest Wi-Fi often can't reach the PC.

### With Alexa

[Voice Monkey](https://voicemonkey.io) (free, 200 requests a month) runs an Alexa routine from a web request, and the Echo at home sends the wake packet. Your PC has to be a Wake-on-LAN device in Alexa already, one that wakes the PC when you turn it on in the Alexa app. It can show as unresponsive and still work.

1. In the Alexa app, enable the skill called **Voice Monkey** and link it. "Alexa Voice Monkey v3" is only the name inside the routine menu.
2. In Voice Monkey, signed in with the same Amazon account, add a Routine Trigger called "Wake PC" and copy its ID. In API Tokens, create a token.
3. In the Alexa app, make a routine. When this happens: Smart Home → Alexa Voice Monkey v3 → VM Routines → Wake PC. Add action: Smart Home → your PC → Power On.
4. On the Mac: **Settings → Connection → Manage computers → Wake with Alexa**. Paste the ID and the token, then **Save and test**.
5. On the phone: **Settings → Wake the PC → Alexa**, with the same ID and token.

The Mac keeps the key in `voice-monkey.json` in the app's data folder, readable only by you. It's saved only after Voice Monkey accepted it, and the token is never shown again.

## 4. Wake on the same network

On the Mac, save the MAC address of that adapter in the same place, written with colons. **Wake** then also sends the wake packet itself, so it works at home without any of the above. The phone can't send the packet itself: it always goes through a home helper or Alexa.

## 5. What Wake does

**Wake** in the menu bar or in **Home → Power** uses every way that is set up, at the same time, because the Mac can't tell which network the PC is on. Then it checks SSH for up to 3 minutes. "Your home helper got it" or "Alexa got it" means the request was taken, not that the PC woke. "Your PC is on" means the PC itself answered.

The button shows whenever the selected PC doesn't answer. It stays hidden if another machine answers at that address, or if the PC answers but refuses the login.

## 6. Test it once

Only when no work is running, with a way to press the power button.

1. Sleep, wait two minutes, then Wake. Do it at home, and again with the Mac or phone on mobile data.
2. Shut down, wait two minutes, then Wake. If it only works from sleep, check the BIOS settings and Fast Startup above.
3. If Windows starts but nothing answers, WSL or its Tailscale didn't start. It has to start with Windows, without anyone signing in.
