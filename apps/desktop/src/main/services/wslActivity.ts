import type { WslActivity } from "./autoSleep";

export interface CpuSample { busy: number; uptime: number }

// Idle dev servers and open SSH sessions don't count as work; writing agents, builds and processor use do.
const CPU_SCRIPT = `echo "@@CPU $(awk '/^cpu /{ for (n = 2; n <= 9; n++) if (n != 5 && n != 6) t += $n; print t }' /proc/stat) $(cut -d' ' -f1 /proc/uptime)"
`;
const ACTIVITY_SCRIPT = `
if [ -n "$(find "$HOME/.claude/projects" "$HOME/.codex/sessions" -type f -mmin -2 2>/dev/null | head -n 1)" ]; then echo "@@AGENT"; fi
if pgrep -f 'vitest|playwright test|pnpm (run )?(build|test|e2e)|cargo build|tsc ' >/dev/null 2>&1; then echo "@@BUILD"; fi
${CPU_SCRIPT}`;

/** Docker's own distributions have no agents or builds of the user's. Containers show up in the processor use all of WSL shares. */
const isDocker = (name: string) => /^docker-desktop(-data)?$/.test(name);

export const wslNames = (listing: string): string[] => listing.replace(/\0/g, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

/** The default distribution is the starred line of `wsl.exe --list --verbose`, in any language. */
export const defaultWsl = (listing: string): string | null => /^\s*\*\s+(.+?)\s{2,}/m.exec(listing.replace(/\0/g, ""))?.[1] ?? null;

export function parseWslActivity(output: string, previous: CpuSample | null): { sample: CpuSample; activity: WslActivity } {
  const match = /^@@CPU (\d+) ([\d.]+)\r?$/m.exec(output);
  if (!match) throw new Error("Incomplete WSL activity check");
  // Kernel counters are in hundredths of a second.
  const sample = { busy: Number(match[1]) / 100, uptime: Number(match[2]) };
  const elapsed = previous ? sample.uptime - previous.uptime : 0;
  const cores = previous && elapsed > 1 && sample.busy >= previous.busy ? (sample.busy - previous.busy) / elapsed : null;
  return { sample, activity: { agent: /^@@AGENT/m.test(output), build: /^@@BUILD/m.test(output), cores } };
}

/** Asks every running distribution by name, so a stopped one never starts. One that doesn't answer makes the whole check fail. */
export function createWslReader(deps: { running: () => Promise<string>; shell: (script: string, name: string) => Promise<string> }) {
  let before = new Map<string, CpuSample>();
  return {
    reset: () => before.clear(),
    async read(): Promise<WslActivity | "stopped"> {
      const names = wslNames(await deps.running());
      const own = names.filter((name) => !isDocker(name));
      const asked = own.length > 0 ? own : names;
      if (asked.length === 0) {
        before.clear();
        return "stopped";
      }
      const answers = await Promise.all(asked.map(async (name) => ({ name, ...parseWslActivity(await deps.shell(isDocker(name) ? CPU_SCRIPT : ACTIVITY_SCRIPT, name), before.get(name) ?? null) })));
      before = new Map(answers.map(({ name, sample }) => [name, sample]));
      const cores = answers.map(({ activity }) => activity.cores);
      return {
        agent: answers.some(({ activity }) => activity.agent),
        build: answers.some(({ activity }) => activity.build),
        cores: cores.some((used) => used === null) ? null : Math.max(...(cores as number[])),
      };
    },
  };
}
