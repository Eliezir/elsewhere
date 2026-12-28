import type { PhoneLights, PhonePair, PhoneStatus } from "@vmc/shared/phone";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChevronRight, HardDrive, Hourglass, Lightbulb } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { lights, space } from "./api";
import { color, font } from "./theme";
import { Card, Press, Row, Text } from "./ui";
import { waitOf, windowsSleep } from "./words";

const LIGHTS: Record<PhoneLights["state"], string> = {
  ready: "Your OpenRGB profiles",
  closed: "Open Elsewhere on Windows to use them",
  none: "Needs a newer Elsewhere on Windows",
  "not-set-up": "Choose the two profiles in Elsewhere on Windows",
  held: "Only in Work mode",
  failed: "OpenRGB didn't answer. Try again",
};
const more = <ChevronRight size={20} color={color.textSoft} />;

/** What else this phone can do on the PC. An older server on the PC shows none of it. */
export function Controls({ pair, status }: { pair: PhonePair; status: PhoneStatus }) {
  const { can, idle } = status;
  const working = useQuery({ queryKey: ["space", pair.host], queryFn: () => space(pair), enabled: can.includes("space"), refetchInterval: ({ state }) => (state.data && state.data.state !== "idle" ? 3_000 : false) }).data?.state;
  if (can.length === 0) return null;
  const verb = idle.action === "sleep" ? "Sleeps" : "Shuts down";
  return (
    <Card>
      {can.includes("lights") && <Lights pair={pair} />}
      {can.includes("space") && <Press onPress={() => router.push("/cleanup")}><Row first={!can.includes("lights")} icon={<HardDrive size={20} color={color.accent} />} title="Free up space" detail={working === "scanning" ? "Looking…" : working === "cleaning" ? "Clearing…" : "Old downloads and build files"} end={more} /></Press>}
      {can.includes("idle") && <Press onPress={() => router.push("/idle")}><Row first={can.length === 1} icon={<Hourglass size={20} color={color.accent} />} title="When it's idle" detail={idle.state === "off" ? windowsSleep(status.sleep) ?? "Stays on" : `${verb} after ${waitOf(idle.idleMinutes)}`} end={more} /></Press>}
    </Card>
  );
}

function Lights({ pair }: { pair: PhonePair }) {
  const client = useQueryClient();
  const key = ["lights", pair.host];
  const query = useQuery({ queryKey: key, queryFn: () => lights(pair), refetchInterval: 30_000 });
  const send = useMutation({ mutationFn: (action: "off" | "restore") => lights(pair, action), onSuccess: (next) => client.setQueryData(key, next) });
  const now = query.data;
  const usable = now?.state === "ready" || now?.state === "failed";
  const detail = send.isError ? "That didn't work. Try again" : !now ? (query.isError ? "Couldn't check them" : "Checking…") : now.state === "ready" && now.last ? `Switched ${now.last === "off" ? "off" : "on"}` : LIGHTS[now.state];
  return (
    <Row first icon={<Lightbulb size={20} color={color.accent} />} title="Lights" detail={detail} lines={2} end={usable ? (
      <View style={{ flexDirection: "row", borderRadius: 16, backgroundColor: color.line, padding: 3, gap: 3 }}>
        {(["off", "restore"] as const).map((action) => {
          const on = now.last === action;
          return (
            <View key={action} style={{ borderRadius: 13, overflow: "hidden", backgroundColor: on ? color.accent : "transparent" }}>
              <Pressable accessibilityRole="button" accessibilityLabel={action === "off" ? "Turn the lights off" : "Turn the lights on"} accessibilityState={{ selected: on, busy: send.isPending, disabled: send.isPending }} disabled={send.isPending} hitSlop={{ top: 6, bottom: 6 }} android_ripple={{ color: "#14664c33" }} onPress={() => send.mutate(action)} style={{ minWidth: 54, height: 40, alignItems: "center", justifyContent: "center" }}>
                {send.isPending && send.variables === action ? <ActivityIndicator size="small" color={on ? color.card : color.accent} /> : <Text style={{ fontFamily: font.semibold, color: on ? color.card : color.text }}>{action === "off" ? "Off" : "On"}</Text>}
              </Pressable>
            </View>
          );
        })}
      </View>
    ) : undefined} />
  );
}
