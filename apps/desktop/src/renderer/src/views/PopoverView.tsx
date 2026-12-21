import { useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clock3, MonitorCheck } from "lucide-react";
import { useLinkStatus, useVmSnapshot } from "@/data/hooks";
import { formatDiskGb } from "@/lib/format";
import { useSettings } from "@/lib/settings";
import { activeOf, hostKind } from "@/lib/hosts";
import { connectionLabel, connectionState, lastReading, profileKey } from "@/lib/connection";
import { useMotionPreset } from "@/lib/motion";
import { Button } from "@/components/motion/button/base";
import { ResultLine, SkeletonBar, useAction } from "@/components/ui";
import { Meter } from "@/components/charts";
import { SwapText } from "@/components/projects/motion";
import type { NavId } from "@/lib/nav";
import mark from "@/assets/retro.png";

function subscribe(handler: () => void) {
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

function readCount() {
  try { return localStorage.getItem("elsewhere:previews"); } catch { return null; }
}

function previewStatus(raw: string | null, key: string) {
  try {
    const entry = JSON.parse(raw ?? "null");
    if (entry?.key === key && Number.isInteger(entry.count) && entry.count >= 0 && Number.isSafeInteger(entry.at)) {
      return entry.count + (entry.count === 1 ? " preview" : " previews") + " · " + lastReading(entry.at);
    }
  } catch { /* No usable scan yet. */ }
  return "Open Dev Preview to scan WSL";
}

function open(section: NavId) {
  void window.api.openMainWindow(section);
}

/** Dark placeholder bars for the tray while the first reading loads. */
function TraySkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-hidden>
      <SkeletonBar width="62%" height={14} className="!bg-white/15" />
      <SkeletonBar width="48%" height={10} className="!bg-white/15" />
      <SkeletonBar height={7} radius={999} className="!bg-white/15" />
      <SkeletonBar width="36%" height={9} className="!bg-white/15" />
    </div>
  );
}

export function PopoverView() {
  const [settings] = useSettings();
  const profile = activeOf(settings);
  const link = useLinkStatus();
  const state = connectionState(profile, link);
  const down = state === "offline" || state === "asleep";
  const snapshot = useVmSnapshot(state === "ok");
  const count = useSyncExternalStore(subscribe, readCount);
  const preset = useMotionPreset();
  const disk = snapshot.data?.health;
  const hasDisk = disk && disk.diskTotalGb > 0;
  const online = state === "ok";
  const pc = hostKind(profile) === "pc";
  const free = hasDisk ? formatDiskGb(disk.diskTotalGb - disk.diskUsedGb) + " free of " + formatDiskGb(disk.diskTotalGb) : "";
  const recheck = useAction(() => window.api.refreshLinkStatus(), {
    loadingMessage: "Checking SSH…",
    resolve: (link) => (link.state === "ok" ? "Connected." : link.state === "approval" ? { state: "warning", message: "SSH needs a new approval." } : { state: "error", message: link.message ?? "Still no response." }),
  });
  const loading = state === "checking" || (online && snapshot.isPending);
  const key = loading ? "loading" : state;

  return <main className="tray">
    <header><img src={mark} alt="" /><div className="min-w-0">
      <h1 className="truncate">Elsewhere{state !== "empty" && " / " + profile.name}</h1>
      <span role="status"><span className={"dot " + state} /><SwapText value={connectionLabel(state, link)} /></span>
    </div></header>
    <section aria-busy={loading || undefined}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={key} {...preset.fadeRise} className="grid gap-1">
          {loading && <TraySkeleton />}
          {!loading && online && <>
            <strong>{pc ? previewStatus(count, profileKey(profile)) : "Virtual machine connected"}</strong>
            {hasDisk ? <>
              <p><SwapText value={free + (pc ? " in WSL" : "")} /></p>
              <div className="tray-meter"><Meter label="Disk used or reserved" value={(disk.diskUsedGb / disk.diskTotalGb) * 100} color="#aae9ba" track="#ffffff26" height={7} /></div>
              <small>Last reading {lastReading(snapshot.dataUpdatedAt)}</small>
            </> : <p>Disk reading unavailable</p>}
          </>}
          {down && <><strong>{state === "asleep" ? profile.name + " is " + (link.sleep?.state === "probably" ? "probably asleep" : "asleep") : "Current status unknown"}</strong>
            {hasDisk ? <p><Clock3 size={14} /> Last reading {lastReading(snapshot.dataUpdatedAt)} · {free}</p> : <p>{state === "asleep" ? "Wake it when you need it." : "No current reading. Check your private connection."}</p>}</>}
          {state === "empty" && <><strong>Add your first computer</strong><p>Set the host address and SSH user in Settings.</p></>}
          {state === "approval" && <><strong>SSH needs a new session</strong><p>Review the selected computer in Connection settings before approving.</p></>}
        </motion.div>
      </AnimatePresence>
    </section>
    <div className="tray-actions">
      {online && pc && <Button variant="secondary" onClick={() => open("devPreview")}>Dev Preview</Button>}
      {online && <Button onClick={() => open("storage")}>Review storage</Button>}
      {down && <Button variant="secondary" disabled={recheck.busy} aria-busy={recheck.busy || undefined} onClick={() => void recheck.run()}>{recheck.busy ? "Checking…" : "Check again"}</Button>}
      {state === "asleep" && <Button onClick={() => open("overview")}>Wake options</Button>}
      {!online && state !== "checking" && state !== "asleep" && <Button onClick={() => open("settings")}>{state === "empty" ? "Add computer" : "Connection settings"}</Button>}
    </div>
    <ResultLine variant="filled" className="empty:hidden" state={recheck.state === "loading" ? "idle" : recheck.state} message={recheck.message} />
    <footer><button className="ui-pressable" onClick={() => open("overview")}><MonitorCheck size={15} /> Open Elsewhere</button><span>by Done.</span></footer>
  </main>;
}
