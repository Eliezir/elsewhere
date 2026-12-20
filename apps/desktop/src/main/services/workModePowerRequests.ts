export type WindowsPowerRequests = "activity-requested" | "no-requests-reported" | "unavailable";

const EXPECTED_SECTIONS = new Set(["DISPLAY", "SYSTEM", "AWAYMODE", "EXECUTION", "PERFBOOST", "ACTIVELOCKSCREEN"]);
const REQUIRED_SECTIONS = ["DISPLAY", "SYSTEM", "AWAYMODE"];
const REQUEST_START = /^\[(?:PROCESS|SERVICE|DRIVER)\]\s+\S/;
const MAX_TEXT_LENGTH = 16_384;

/**
 * A positive power request vetoes sleep; an empty or unsupported response
 * never proves idle. Do not return requester names or localized raw output.
 */
export function classifyWindowsPowerRequests(stdout: string): WindowsPowerRequests {
  if (stdout.length > MAX_TEXT_LENGTH || stdout.includes("\0")) return "unavailable";
  const lines = stdout.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const sections = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of lines) {
    const header = /^([A-Z]+):$/.exec(line);
    if (header) {
      const name = header[1];
      if (!name || !EXPECTED_SECTIONS.has(name) || sections.has(name)) return "unavailable";
      current = [];
      sections.set(name, current);
    } else if (current) {
      current.push(line);
    } else {
      return "unavailable";
    }
  }

  if (!REQUIRED_SECTIONS.every((name) => sections.has(name))) return "unavailable";
  let found = false;
  for (const entries of sections.values()) {
    if (entries.length === 1 && entries[0] === "None.") continue;
    if (!entries[0] || !REQUEST_START.test(entries[0])) return "unavailable";
    found = true;
  }
  return found ? "activity-requested" : "no-requests-reported";
}
