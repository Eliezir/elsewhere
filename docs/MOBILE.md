# Android app

Early version. It shows what the PC is doing (free disk, memory, coding agents, running projects, what it will do when idle) and can put it to sleep, restart it, shut it down or cancel an idle shutdown.

## How it works

- `apps/mobile` is an Expo (React Native) app.
- `apps/daemon` is a small server that runs in WSL. It runs the same scripts the Mac app runs over SSH.
- `packages/shared/src/phone.ts` is the contract between the two.

The server listens only on the PC's Tailscale address, port 47615. The phone needs Tailscale turned on. Traffic is plain HTTP inside Tailscale's encrypted connection, and the app refuses any address outside Tailscale.

Every request needs the secret from the pairing code. **Anyone with the code can control the PC's power**, so don't share pictures of it. The server can't delete files, and it sends agent project names but never what an agent wrote.

The phone can't wake the PC, because the server sleeps with it. Use the Alexa routine.

## Try it

1. In the repository on WSL: `pnpm install && pnpm --filter @vmc/daemon build`
2. Start the server: `node apps/daemon/dist/elsewhere-phone.mjs`
3. In another terminal, show the pairing code: `node apps/daemon/dist/elsewhere-phone.mjs pair`
4. Install the app on the phone and scan the code.

To unpair every phone, run the same file with `reset`, then restart the server.

## Build the app

It needs the Android SDK and Java 17 or newer: `pnpm --filter @vmc/mobile android`. It doesn't run in Expo Go, because it talks plain HTTP over Tailscale.

Check the bundle without the SDK: `pnpm --filter @vmc/mobile bundle`.
