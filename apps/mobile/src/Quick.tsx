import type { PhonePair, PhoneStatus } from "@vmc/shared/phone";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Lightbulb, PowerOff } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { otherLights, readLights, shutDownWhenFinished } from "./check";
import { usePaper } from "./look";
import { hiddenStore } from "./pair";
import { shows } from "./state";
import { color, font } from "./theme";
import { Text } from "./ui";
import { finishes, LIGHTS, waitsText } from "./words";

/** What's worth one tap: the lights, and shutting down once the work is done. An older server on the PC shows neither. */
export function Quick({ pair, status, onChange }: { pair: PhonePair; status: PhoneStatus; onChange: () => void }) {
  const { idle } = status;
  const hidden = hiddenStore.use() ?? [];
  const can = (["lights", "finish"] as const).filter((part) => status.can.includes(part) && shows(part, hidden, idle));
  if (!can.includes("lights") && !can.includes("finish")) return null;
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {can.includes("lights") && <Lights pair={pair} />}
      {can.includes("finish") && <Finish idle={idle} onChange={onChange} />}
    </View>
  );
}

function Lights({ pair }: { pair: PhonePair }) {
  const client = useQueryClient();
  const key = ["lights", pair.host];
  const { data: now, isError } = useQuery({ queryKey: key, queryFn: () => readLights(), refetchInterval: 30_000 });
  const send = useMutation({
    mutationFn: readLights,
    onSuccess: (next) => {
      client.setQueryData(key, next);
      tick();
    },
  });
  const usable = now?.state === "ready" || now?.state === "failed";
  const on = usable && now.last === "restore";
  const detail = send.isError ? "That didn't work. Try again" : !now ? (isError ? "Couldn't check them" : "Checking…") : now.state !== "ready" ? LIGHTS[now.state] : now.last === "off" ? "Off" : on ? "On" : LIGHTS.ready;
  return <Tile title="Lights" detail={detail} on={on} icon={(ink) => <Lightbulb size={22} color={ink} />} disabled={!usable} busy={send.isPending} onPress={() => now && send.mutate(otherLights(now))} />;
}

function Finish({ idle, onChange }: { idle: PhoneStatus["idle"]; onChange: () => void }) {
  const on = finishes(idle);
  const send = useMutation({ mutationFn: shutDownWhenFinished, onSuccess: tick, onSettled: onChange });
  const detail = send.isError ? send.error.message : on ? waitsText(idle) : "Off";
  return <Tile title="Shut down when finished" detail={detail} on={on} icon={(ink) => <PowerOff size={22} color={ink} />} busy={send.isPending} onPress={() => send.mutate(!on)} />;
}

const tick = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

/** A switch the size of a thumb, filled while it's on. */
function Tile({ title, detail, icon, on, busy, disabled = false, onPress }: { title: string; detail: string; icon: (ink: string) => ReactNode; on: boolean; busy: boolean; disabled?: boolean; onPress: () => void }) {
  const paper = usePaper();
  const ink = on ? color.light : paper.text;
  return (
    <View style={{ flex: 1, borderRadius: 24, overflow: "hidden", backgroundColor: on ? paper.fill : paper.card }}>
      <Pressable accessibilityRole="switch" accessibilityLabel={`${title}. ${detail}`} accessibilityState={{ checked: on, busy, disabled: disabled || busy }} disabled={disabled || busy} onPress={onPress} android_ripple={{ color: on ? "#ffffff33" : `${paper.accent}22` }} style={{ flex: 1, minHeight: 148, padding: 16, gap: 10, justifyContent: "space-between" }}>
        <View style={{ height: 24, justifyContent: "center", alignItems: "flex-start", opacity: disabled ? 0.45 : 1 }}>{busy ? <ActivityIndicator size="small" color={ink} /> : icon(on ? paper.tint : paper.accent)}</View>
        <View>
          <Text style={{ fontFamily: font.bold, color: ink }} numberOfLines={2}>{title}</Text>
          <Text kind="small" numberOfLines={2} style={{ color: on ? `${color.light}cc` : paper.textSoft }}>{detail}</Text>
        </View>
      </Pressable>
    </View>
  );
}
