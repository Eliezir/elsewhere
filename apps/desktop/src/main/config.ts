export const VM_NAME = "adt-dev";
export const MAIN_WINDOW_SIZE = { width: 1240, height: 800 } as const;
export const POPOVER_SIZE = { width: 386, height: 348 } as const;
export const TAILSCALE_APP = process.platform === "win32" ? "C:\\Program Files\\Tailscale\\tailscale-ipn.exe" : "/Applications/Tailscale.app";
export const TAILSCALE_CLI_CANDIDATES = [
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
  "C:\\Program Files\\Tailscale\\tailscale.exe",
  "/opt/homebrew/bin/tailscale",
  "/usr/local/bin/tailscale",
] as const;
