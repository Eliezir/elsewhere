# Dev Preview over WSL

Dev Preview is an isolated **renderer** preview. It doesn't run the project's
Electron main process, preload, native permissions or local integrations on
the Mac. The project build stays on the Windows/WSL host. Loading its interface
in this preview does not install or copy that project locally.

1. In WSL, run `electron-vite dev` from each project's Git working tree with a
   different renderer port. Use `renderer.server.host: "127.0.0.1"` in each
   electron-vite config if the development server otherwise binds to IPv6-only
   localhost. No public bind or firewall opening is needed.
2. Select the Windows/WSL profile in Elsewhere and open **Dev Preview → Scan WSL**.
   The app identifies same-user electron-vite listeners whose loopback port
   serves the Vite client. For Electron projects that run the renderer without
   starting Electron itself, a Git checkout can opt in using the exact package
   script `"dev:renderer": "tsx scripts/dev-renderer.ts"` and declaring an
   `electron` dependency. Run that script from the checkout root, with a local
   TSX install and an IPv4 loopback renderer. The scan checks the actual
   listener's Node/TSX entry point and the Vite client; it never runs the script.
   Ordinary Vite servers and Node inspector ports do
   not count. The scan is bounded and does not invoke project scripts.
3. The project list shows a locally rendered project icon, WSL port, and the
   checkout's current Git branch (or a short commit for detached HEAD). Open a
   preview for each renderer. Elsewhere rechecks the project and remote
   port, then uses a target-bound loopback SSH forward. HMR normally uses the
   same forwarded origin. Projects with hardcoded WebSocket hosts/ports or
   separate backend ports need tailored configuration.
4. Test that editing one renderer changes only its own preview. If either
   project relies on an Electron preload, its renderer may show degraded
   functionality; a real native preview requires a separately trusted local
   shell and is not part of this version.

The scanner expects standard Linux `ss`, `curl`, `git`, `awk` and GNU
coreutils on the selected WSL host. The additional headless TSX check needs
`python3`; without it the legacy electron-vite check remains available. It doesn't enumerate other users' jobs or
open windows merely because a process appeared. Preview windows have no
Elsewhere IPC bridge, use a nonpersistent session, and block permission grants,
downloads, window opening and off-origin requests.
