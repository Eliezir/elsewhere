import type { PhonePair, PhoneStatus } from "@vmc/shared/phone";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChevronRight, HardDrive, Hourglass } from "lucide-react-native";
import { space } from "./api";
import { usePaper } from "./look";
import { hiddenStore } from "./pair";
import { shows } from "./state";
import { Card, Press, Row } from "./ui";
import { finishes, waitOf, windowsSleep } from "./words";

/** What else this phone can do on the PC. An older server on the PC shows none of it. */
export function Controls({ pair, status }: { pair: PhonePair; status: PhoneStatus }) {
  const { idle } = status;
  const paper = usePaper();
  const hidden = hiddenStore.use() ?? [];
  const can = (["space", "idle"] as const).filter((part) => status.can.includes(part) && shows(part, hidden, idle));
  const working = useQuery({ queryKey: ["space", pair.host], queryFn: () => space(pair), enabled: can.includes("space"), refetchInterval: ({ state }) => (state.data && state.data.state !== "idle" ? 3_000 : false) }).data?.state;
  if (!can.includes("space") && !can.includes("idle")) return null;
  const more = <ChevronRight size={20} color={paper.textSoft} />;
  const verb = idle.action === "sleep" ? "Sleeps" : "Shuts down";
  return (
    <Card>
      {can.includes("space") && <Press onPress={() => router.push("/cleanup")}><Row first icon={<HardDrive size={20} color={paper.accent} />} title="Free up space" detail={working === "scanning" ? "Looking…" : working === "cleaning" ? "Clearing…" : "Package caches and old build files"} end={more} /></Press>}
      {can.includes("idle") && <Press onPress={() => router.push("/idle")}><Row first={!can.includes("space")} icon={<Hourglass size={20} color={paper.accent} />} title="When it's idle" detail={idle.state === "off" ? windowsSleep(status.sleep) ?? "Stays on" : finishes(idle) ? `${verb} when everything finishes` : `${verb} after ${waitOf(idle.idleMinutes)}`} end={more} /></Press>}
    </Card>
  );
}
