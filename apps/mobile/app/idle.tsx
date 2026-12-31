import { FINISH_MINUTES } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import { Redirect, router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { stayOn, whenIdle } from "../src/api";
import { check, shutDownWhenFinished } from "../src/check";
import { useChecked } from "../src/checked";
import { pairStore, useCanWake } from "../src/pair";
import { BackButton, Dock, DockLine, DockText, Group, Headline, Key, Keys, Press, Radio, Row, Scenery, TopBar } from "../src/ui";
import { finishes, waitOf, windowsSleep } from "../src/words";

type Choice = "stay" | "sleep" | "shutdown" | "finish";
const CHOICES: { id: Choice; title: string; detail: string }[] = [
  { id: "stay", title: "Stay on", detail: "Until you or Windows change it" },
  { id: "sleep", title: "Sleep", detail: "Everything stays open" },
  { id: "shutdown", title: "Shut down", detail: "Every app closes" },
  { id: "finish", title: "Shut down when everything finishes", detail: `One time, after ${FINISH_MINUTES} quiet minutes` },
];
const MINUTES = [15, 30, 60, 120];

/** What the PC does by itself when WSL goes quiet. */
export default function Idle() {
  const pair = pairStore.use();
  const canWake = useCanWake();
  const query = useChecked(pair ?? null);
  const status = query.data?.status ?? null;
  const now: { choice: Choice; minutes: number } | null = status && { choice: status.idle.state === "off" ? "stay" : finishes(status.idle) ? "finish" : status.idle.action ?? "shutdown", minutes: finishes(status.idle) ? 30 : status.idle.idleMinutes ?? 30 };
  const choices = status?.can.includes("finish") ? CHOICES : CHOICES.filter(({ id }) => id !== "finish");
  const [choice, setChoice] = useState<Choice | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const action = choice ?? now?.choice ?? "stay";
  const wait = minutes ?? now?.minutes ?? 30;
  const timed = action === "sleep" || action === "shutdown";
  const save = useMutation({
    mutationFn: async () => {
      if (!pair) return;
      await (action === "stay" ? stayOn(pair) : action === "finish" ? shutDownWhenFinished(true) : whenIdle(pair, { action, idleMinutes: wait }));
      // A check that was already running may have read the old choice, so the one after it counts.
      await check();
      await query.refetch();
    },
    onSuccess: () => (router.canGoBack() ? router.back() : router.replace("/")),
  });
  if (pair === null) return <Redirect href="/pair" />;
  const changed = now !== null && (action !== now.choice || (timed && wait !== now.minutes));
  const waits = MINUTES.includes(wait) ? MINUTES : [...MINUTES, wait].sort((a, b) => a - b);
  return (
    <Scenery scene="on" dim>
      <TopBar name="When it's idle" action={<BackButton />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 22, paddingBottom: 12 }}>
        <Headline text="When idle." detail="Idle means no agent is working, no build or test is running, and WSL is quiet. It doesn't notice games or videos in Windows." />
        <Group title="Then the PC should">
          <View accessibilityRole="radiogroup">
            {choices.map(({ id, title, detail }, i) => <Press key={id} role="radio" selected={action === id} disabled={!now || save.isPending} onPress={() => setChoice(id)}><Row lines={2} titleLines={2} first={i === 0} title={title} detail={(id === "stay" && windowsSleep(status?.sleep ?? null)) || detail} end={<Radio on={now !== null && action === id} />} /></Press>)}
          </View>
        </Group>
        {now && timed && (
          <Group title="After">
            <View accessibilityRole="radiogroup">
              {waits.map((m, i) => <Press key={m} role="radio" selected={wait === m} disabled={save.isPending} onPress={() => setMinutes(m)}><Row first={i === 0} title={waitOf(m)} detail="With nothing going on" end={<Radio on={wait === m} />} /></Press>)}
            </View>
          </Group>
        )}
      </ScrollView>
      <Dock scene="on">
        {!now ? <DockText title="Reaching your PC…" /> : (
          <>
            {(save.isError || (action !== "stay" && !canWake)) && <View style={{ paddingHorizontal: 14, paddingTop: 10, gap: 6 }} accessibilityLiveRegion="polite">
              {save.isError ? <DockLine tone="danger">{save.error.message}</DockLine> : <DockLine>{`To ${action === "sleep" ? "wake it" : "turn it on again"} from here, first choose what wakes it, in Settings.`}</DockLine>}
            </View>}
            <Keys><Key tone="main" label="Save" disabled={!changed} busy={save.isPending} onPress={() => save.mutate()} /></Keys>
          </>
        )}
      </Dock>
    </Scenery>
  );
}
