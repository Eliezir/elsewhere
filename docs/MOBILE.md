# Android app

Early version. It shows what the PC is doing (free disk, memory, coding agents, running projects, what it will do when idle) and can put it to sleep, restart it, shut it down or cancel an idle shutdown.

## How it works

- `apps/mobile` is an Expo (React Native) app.
- `apps/daemon` is a small server that runs in WSL. It runs the same scripts the Mac app runs over SSH.
- `packages/shared/src/phone.ts` is the contract between the two.

The server listens only on the PC's Tailscale address, port 47615. The phone needs Tailscale turned on. Traffic is plain HTTP inside Tailscale's encrypted connection, and the app refuses addresses outside Tailscale's range. Mobile carriers use the same range, so with Tailscale turned off a request, with its secret, can go to the carrier's network instead. The secret is useless without access to your Tailscale network.

Every request needs the secret from the pairing code. **Anyone with the code can control the PC's power**, so don't share pictures of it. The server can't delete files, and it sends agent project names but never what an agent wrote.

The phone can't wake the PC, because the server sleeps with it. Use the Alexa routine.

## Turn it on

In Elsewhere on the Mac or on Windows: **Settings → PC & Peripherals → Android app → Turn on**, then **Show pairing code** and scan it with the app. The code hides after 2 minutes.

- The server is installed as a user service in WSL and starts with it. WSL needs Tailscale, systemd and Node.js 22 or newer. Turning it on also turns on `loginctl enable-linger` for your WSL user, so the server keeps running with no WSL window open. Turning it off leaves that setting as it is.
- **Unpair all phones** makes every earlier code useless.
- **Turn off** stops and removes the server. Phones you paired work again if you turn it back on.
- After an update of Elsewhere, the row says when the server is from another version. Choose **Update phone server**. Paired phones stay paired.

## Build the app

It needs the Android SDK and Java 17 or newer: `pnpm --filter @vmc/mobile android`. It doesn't run in Expo Go, because it talks plain HTTP over Tailscale.

Check the bundle without the SDK: `pnpm --filter @vmc/mobile bundle`.
