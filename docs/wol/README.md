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

## 3. Wake with Alexa, from any network

A sleeping PC can't hear anything from outside its own network. [Voice Monkey](https://voicemonkey.io) (free, 200 requests a month) runs an Alexa routine from a web request, and the Echo at home sends the wake packet. Your PC has to be a Wake-on-LAN device in Alexa already, one that wakes the PC when you turn it on in the Alexa app. It can show as unresponsive and still work.

1. In the Alexa app, enable the skill called **Voice Monkey** and link it. "Alexa Voice Monkey v3" is only the name inside the routine menu.
2. In Voice Monkey, signed in with the same Amazon account, add a Routine Trigger called "Wake PC" and copy its ID. In API Tokens, create a token.
3. In the Alexa app, make a routine. When this happens: Smart Home → Alexa Voice Monkey v3 → VM Routines → Wake PC. Add action: Smart Home → your PC → Power On.
4. On the Mac: **Settings → Connection → Manage computers → Wake with Alexa**. Paste the ID and the token, then **Save and test**.
5. On the phone: **Settings → Wake with Alexa**, with the same ID and token.

The Mac keeps the key in `voice-monkey.json` in the app's data folder, readable only by you. It's saved only after Voice Monkey accepted it, and the token is never shown again.

## 4. Wake on the same network, without Alexa

On the Mac, save the MAC address of that adapter in the same place, written with colons. **Wake** then also sends the wake packet itself, so it works at home when Alexa or the internet doesn't. The phone always goes through Alexa.

## 5. What Wake does

**Wake** in the menu bar or in **Home → Power** uses every way that is set up, at the same time, because the Mac can't tell which network the PC is on. Then it checks SSH for up to 3 minutes. "Alexa got it" means the request was taken, not that the PC woke. "Your PC is on" means the PC itself answered.

The button shows whenever the selected PC doesn't answer. It stays hidden if another machine answers at that address, or if the PC answers but refuses the login.

## 6. Test it once

Only when no work is running, with a way to press the power button.

1. Sleep, wait two minutes, then Wake. Do it at home, and again with the Mac or phone on mobile data.
2. Shut down, wait two minutes, then Wake. If it only works from sleep, check the BIOS settings and Fast Startup above.
3. If Windows starts but nothing answers, WSL or its Tailscale didn't start. It has to start with Windows, without anyone signing in.
