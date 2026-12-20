# Wake-on-LAN for the WSL PC

Nothing here has been run. Do it in this order, once, when you are at the PC.

PC facts found earlier: adapter `Ethernet 2` (Realtek 2.5GbE), MAC shown by `Get-NetAdapter`, Fast Startup was on, S3 standby is available.

## 1. Windows

1. Open PowerShell as administrator.
2. Look first, change nothing: `powershell -ExecutionPolicy Bypass -File enable-wol.ps1`
3. If the numbers look right: `powershell -ExecutionPolicy Bypass -File enable-wol.ps1 -Apply`

The script turns on magic-packet wake (no pattern wake, so random traffic can't wake it), turns off the energy-saving Ethernet modes, and turns off Fast Startup. It leaves hibernation itself alone.

## 2. BIOS

- Enable Wake on LAN (often "PCI-E wake" or "Power on by PCI-E").
- Turn off ErP / EuP Ready. It cuts power to the network card when the PC is off.

## 3. Elsewhere

Settings → Connection → host "WSL PC" → paste the MAC address of that adapter, written with colons. Choose **Local network** to send a wake packet from Overview → Power. A sent packet is only a request, not evidence that the PC woke.

## 4. Away from home with an existing Alexa routine

1. For this PC in Elsewhere **Settings → Connection**, choose **Existing Alexa routine** as its wake method. No MAC address, cloud credentials, or extra relay is required for this setting.
2. Run the wake routine yourself in Alexa, just as you do today. Elsewhere does not invoke, install, or log into Alexa.
3. In Elsewhere **Overview → Power** (or the same host in Settings), click **Check SSH** for one new session to the selected host, or **Wait for SSH** to retry during boot for up to one minute. The wait stops on approval, a host change, an SSH identity or access error, or when you cancel. It does not send a wake request. If Tailscale asks for approval, open it and then check again. “SSH connection confirmed” means the intended SSH endpoint answered, not that Elsewhere caused it to wake.

## 5. Validate both parts when it is safe to pause work

- On the same home network, use **Wake on local network**, then **Check SSH**. Only test sleep or shutdown when there is no active work and physical recovery is available.
- Off the home network, run the existing Alexa routine and separately check SSH. No packet is sent by Elsewhere in Alexa mode.
- Successful Windows wake and SSH access are different. If the Tailscale endpoint lives inside WSL, Windows may be awake while WSL or Tailscale is not running. Confirm the intended SSH endpoint resumes before relying on it unattended.
- Without an existing off-network wake path or a trusted, always-on device on the home LAN, Elsewhere cannot wake a sleeping PC from another network. It does not create a relay or open a public port.
