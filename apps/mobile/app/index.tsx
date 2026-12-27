import type { PhonePair, PhoneStatus } from "@vmc/shared/phone";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { Bot, Moon } from "lucide-react-native";
import { useState } from "react";
import { Alert, Image, Linking, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getStatus, PcError, stayOn } from "../src/api";
import { forgetPair, usePair } from "../src/pair";
import { Power } from "../src/Power";
import mascot from "../assets/mascot.png";
import { color, font } from "../src/theme";
import { Button, Card, Meter, Row, Section, Text } from "../src/ui";
import { agentText, duration, idleText, isWorking } from "../src/words";

export default function Home() {
  const pair = usePair();
  return pair ? <Pc key={pair.host} pair={pair} /> : <Redirect href="/pair" />;
}

const gb = (value: number) => `${value >= 10 ? Math.round(value) : value.toFixed(1)} GB`;

function Pc({ pair }: { pair: PhonePair }) {
  const insets = useSafeAreaInsets();
  const [pulling, setPulling] = useState(false);
  const query = useQuery({
    queryKey: ["status", pair.host],
    queryFn: () => getStatus(pair),
    refetchInterval: ({ state }) => (state.data?.idle.state === "counting-down" || state.data?.scanning ? 3_000 : 10_000),
  });
  const away = query.isError;
  const status = query.data;
  const refresh = async () => {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  };
  const forget = () => Alert.alert("Forget this PC?", "You'll need to scan its pairing code again.", [{ text: "Cancel", style: "cancel" }, { text: "Forget", style: "destructive", onPress: () => void forgetPair() }]);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void refresh()} progressViewOffset={insets.top} colors={[color.accent]} />}>
      <View style={[styles.hero, { paddingTop: insets.top + 16 }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Image source={mascot} style={styles.mascot} accessible={false} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text kind="display" accessibilityRole="header" numberOfLines={1} style={{ color: color.onForest }}>{status?.name ?? "Your PC"}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }} accessibilityLiveRegion="polite">
              <View style={[styles.dot, { backgroundColor: away ? color.sleep : status ? "#aae9ba" : color.onForestSoft }]} />
              <Text kind="small" style={{ color: color.onForestSoft }}>{away ? "Not answering" : !status ? "Connecting…" : `On${status.health ? ` for ${duration(status.health.uptimeSeconds)}` : ""}`}</Text>
            </View>
          </View>
        </View>
        {!away && status?.health && <Health health={status.health} />}
      </View>
      <View style={{ padding: 16, gap: 22 }}>
        {away ? <Away error={query.error} busy={query.isFetching} retry={() => void query.refetch()} /> : status ? <Live pair={pair} status={status} refetch={() => void query.refetch()} />
          : <Card style={{ padding: 16 }}><Text kind="small">Reaching your PC over Tailscale…</Text></Card>}
        <Button tone="quiet" label="Forget this PC" onPress={forget} style={{ alignSelf: "center" }} />
      </View>
    </ScrollView>
  );
}

function Health({ health }: { health: NonNullable<PhoneStatus["health"]> }) {
  const items = [
    { label: "Disk", text: `${gb(health.diskTotalGb - health.diskUsedGb)} free`, value: (health.diskUsedGb / health.diskTotalGb) * 100 },
    { label: "Memory", text: `${gb(health.memUsedGb)} used`, value: (health.memUsedGb / health.memTotalGb) * 100 },
    { label: "CPU", text: `${health.cpu}%`, value: health.cpu },
  ];
  return (
    <View style={{ flexDirection: "row", gap: 14 }}>
      {items.map(({ label, text, value }) => (
        <View key={label} style={{ flex: 1, gap: 5 }}>
          <Text kind="small" style={{ color: color.onForestSoft }}>{label}</Text>
          <Text style={{ color: color.onForest, fontFamily: font.bold }}>{text}</Text>
          <Meter dark label={`${label} used`} value={value} />
        </View>
      ))}
    </View>
  );
}

function Live({ pair, status, refetch }: { pair: PhonePair; status: PhoneStatus; refetch: () => void }) {
  const counting = status.idle.state === "counting-down";
  const keep = useMutation({ mutationFn: () => stayOn(pair), onSettled: refetch });
  const projects = status.projects ?? [];
  return (
    <>
      <Card style={[{ padding: 14, gap: 12 }, counting && { backgroundColor: color.warningFill, borderColor: "#f0d48f" }]} accessibilityLiveRegion="polite">
        <Text kind="strong" style={counting && { color: color.warning }}>{idleText(status)}</Text>
        {status.idle.state !== "off" && <Button tone={counting ? "primary" : "outline"} label={counting ? "Keep it on" : status.idle.action === "sleep" ? "Turn off idle sleep" : "Turn off idle shutdown"} busy={keep.isPending} onPress={() => keep.mutate()} />}
        {keep.isError && <Text kind="small" style={{ color: color.danger }}>{keep.error.message}</Text>}
      </Card>
      <Section title="Agents">
        <Card>
          {status.agents.length === 0 ? <Text kind="small" style={{ padding: 16 }}>No agent has worked in the last hour.</Text>
            : status.agents.map((agent, i) => (
              <Row key={`${agent.tool}:${agent.project}:${i}`} first={i === 0} icon={<Bot size={20} color={isWorking(agent.idleSeconds) ? color.accent : color.textSoft} />}
                title={agent.project} detail={`${agent.tool === "claude" ? "Claude" : "Codex"} · ${agentText(agent.idleSeconds)}`}
                end={isWorking(agent.idleSeconds) ? <View style={[styles.dot, { backgroundColor: color.accent }]} /> : undefined} />
            ))}
        </Card>
      </Section>
      <Section title="Running projects">
        <Card>
          {projects.length === 0 ? <Text kind="small" style={{ padding: 16 }}>{status.scanning ? "Looking for projects…" : status.projects === null ? "Couldn't look for projects this time." : "Nothing running in WSL."}</Text>
            : projects.map((project, i) => <Row key={project.port} first={i === 0} title={project.name} detail={project.ref ?? "No branch"} end={<Text kind="small">{`:${project.port}`}</Text>} />)}
        </Card>
      </Section>
      <Power pair={pair} name={status.name} onSent={refetch} />
    </>
  );
}

function Away({ error, busy, retry }: { error: Error; busy: boolean; retry: () => void }) {
  const kind = error instanceof PcError ? error.kind : "failed";
  const [noAlexa, setNoAlexa] = useState(false);
  if (kind !== "away") return <Card style={{ padding: 16, gap: 12 }}><Text kind="strong">{error.message}</Text><Button label="Try again" busy={busy} onPress={retry} /></Card>;
  return (
    <Card style={{ padding: 18, gap: 14 }}>
      <Moon size={26} color={color.accent} />
      <View style={{ gap: 4 }}>
        <Text kind="title">Your PC isn't answering</Text>
        <Text kind="small">It may be asleep or off, or Tailscale may be off on this phone. Your Alexa routine can wake it.</Text>
        {noAlexa && <Text kind="small" style={{ color: color.danger }}>The Alexa app didn't open. Open it yourself and run your wake routine.</Text>}
      </View>
      <Button tone="primary" label="Open Alexa" onPress={() => void Linking.openURL("alexa://").catch(() => setNoAlexa(true))} />
      <Button label="Try again" busy={busy} onPress={retry} />
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.forest, paddingHorizontal: 20, paddingBottom: 22, gap: 20, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  mascot: { width: 58, height: 58, borderRadius: 16 },
  dot: { width: 9, height: 9, borderRadius: 9 },
});
