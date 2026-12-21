/**
 * Decodes `wsl.exe --list --running --quiet`. wsl.exe can print notices on stderr
 * (for example NAT or .wslconfig warnings) while still exiting 0 with a valid listing,
 * so only the exit status decides whether the inventory is available.
 */
export function decodeWslListing(error: Error | null, output: Buffer): string {
  if (error) throw error;
  return output.includes(0) ? output.toString("utf16le") : output.toString("utf8");
}
