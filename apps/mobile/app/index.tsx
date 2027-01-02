import type { PhonePair, PhoneStatus } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { Check, ChevronRight, Download, Ellipsis, ExternalLink, Power as PowerIcon, RotateCcw, Sun, X } from "lucide-react-native";
import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { stayOn } from "../src/api";
import { askToNotify, refreshNotification, sawNewVersion, seeOff } from "../src/background";
import { openChat, tapOf } from "../src/chats";
import { keepOn, wakePc, type Checked } from "../src/check";
import { useChecked } from "../src/checked";
import { Controls } from "../src/Controls";
import { usePaper } from "../src/look";
import { native } from "../src/native";
import { Now } from "../src/Now";
import { hiddenStore, memoryStore, pairStore, skippedStore, useCanWake, wakeStore } from "../src/pair";
import { Power } from "../src/Power";
import { Bar, useNow } from "../src/Progress";
import { Quick } from "../src/Quick";
import { ProjectIcon, useIcons } from "../src/ProjectIcon";
import { leavesAt, secondsLeft, shows, WAKE_MS, type Action, type Sent, type State } from "../src/state";
import { forgetTailscaleError, turnOnTailscale, useTailscale } from "../src/tailscale";
import { font, sceneOf } from "../src/theme";
import { Tour, type Spot, type TourStop } from "../src/Tour";
import { Card, Dock, DockLine, DockText, Headline, Key, Keys, Press, RoundButton, Row, Scenery, Text, TopBar } from "../src/ui";
import { openApk, useNewApk } from "../src/updates";
import { agentLine, askLine, clock, countdown, duration, finishes, headline, idleText, isWorking, leaving, stayedText } from "../src/words";

export default function Home() {
  const pair = pairStore.use();
  return pair ? <Pc key={pair.host} pair={pair} /> : <Redirect href="/pair" />;
}

const isAction = (value: unknown): value is Action => value === "sleep" || value === "shutdown" || value === "restart";

function Pc({ pair }: { pair: PhonePair }) {
  const link = useLocalSearchParams<{ ask?: string; tour?: string }>();
  const paper = usePaper();
  const [asking, setAsking] = useState<Action | null>(null);
  const [pulling, setPulling] = useState(false);
  const canWake = useCanWake();
  const turning = useTailscale().busy;
  const saved = memoryStore.use();
  const query = useChecked(pair);
  const hidden = hiddenStore.use() ?? [];
  const quick = useRef<Spot>(null);
  const dock = useRef<Spot>(null);
  const menu = useRef<Spot>(null);
  const refetch = () => void query.refetch();
  const wake = useMutation({ mutationFn: wakePc, onSuccess: refetch });

  // The widget opens the app with the question already up. A link can only ask about the PC; it never acts on it.
  useEffect(() => {
    if (isAction(link.ask)) setAsking(link.ask);
    else return;
    router.setParams({ ask: undefined });
  }, [link.ask]);
  useEffect(() => void askToNotify().then((ok) => (ok ? refreshNotification() : undefined)), []);

  // What was sent is known here before the next check, so the screen changes with the tap.
  const checked = query.data ? withSent(query.data, saved?.sent ?? null) : null;
  const state = checked?.state;
  const status = checked?.status ?? null;
  const sent = state === "leaving" ? checked?.memory.sent ?? null : null;
  const counting = sent === null && status?.idle.state === "counting-down";
  const scene = state ? sceneOf(state) : "fog";
  useEffect(() => { if (sent) void seeOff().then(refetch); }, [sent?.at]);
  const pull = async () => {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  };
  const onWake = () => (canWake ? wake.mutate() : router.push("/wake"));

  const lights = (status?.can.includes("lights") ?? false) && shows("lights", hidden);
  const finish = (status?.can.includes("finish") ?? false) && shows("finish", hidden, status?.idle);
  const stops: TourStop[] = [
    ...(lights || finish ? [{ target: quick, title: "One tap", text: [lights && "Switch the PC's lights.", finish && "Going to bed? The PC can shut down by itself once the work is finished."].filter(Boolean).join(" ") }] : []),
    { target: dock, title: "Power", text: status ? "Sleep, restart or shut down the PC. If it's busy, you're asked first. When it's asleep, the button to wake it is here." : "What you can do now is always here. When the PC is on, that's sleep, restart and shut down." },
    ...(shows("agents", hidden) ? [{ title: "Your agents", text: "When a coding agent asks you something, it shows at the top of this screen. What's running is further down." }] : []),
    { target: menu, title: "Settings", text: "Change what the app shows, set up waking from far away, add the widget, or see this again." },
  ];
  const touring = link.tour === "1" && checked !== null && !sent && !counting && asking === null;

  return (
    <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }} importantForAccessibility={touring ? "no-hide-descendants" : "auto"} aria-hidden={touring}>
    <Scenery scene={scene} turning={sent ? { into: sceneOf(AFTER[sent.action]), from: sent.at, to: leavesAt(sent) } : state === "waking" && checked?.memory.wakeAt ? { into: "on", from: checked.memory.wakeAt, to: checked.memory.wakeAt + WAKE_MS } : null} dim={asking !== null && status !== null && !sent}>
      <TopBar name={checked?.memory.name ?? saved?.name ?? "Your PC"} action={<View ref={menu} collapsable={false}><RoundButton label="Settings" icon={(ink) => <Ellipsis size={20} color={ink} />} onPress={() => router.push("/settings")} /></View>} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", gap: 200 }} refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} colors={[paper.accent]} progressBackgroundColor={paper.card} />}>
        {sent ? <Leaving sent={sent} name={checked?.memory.name ?? "the PC"} /> : checked && state ? <Headline overPicture live={!counting} text={counting && status ? countdown(status.idle.secondsLeft ?? 0) : headline(state, checked.memory)} detail={counting && status ? `until the PC ${status.idle.action === "sleep" ? "sleeps" : "shuts down"}. ${finishes(status.idle) ? "Everything has finished" : "Nobody is using it"}.` : detailOf(checked)} /> : <Headline overPicture text="Looking." detail="Reaching your PC over Tailscale." />}
        {status && !sent && asking === null && <Live pair={pair} status={status} quick={quick} onChange={refetch} />}
      </ScrollView>
      <Dock spot={dock}>
        {!checked || !state ? <DockText title={turning ? "Turning Tailscale on" : "One moment…"} />
          : sent ? <LeavingDock sent={sent} canCancel={checked.memory.canCancel} onKept={refetch} />
          : status ? (counting && asking === null ? <KeepOn pair={pair} onDone={refetch} /> : <Power canFinish={status.can.includes("finish") && !finishes(status.idle)} asking={asking} choose={setAsking} canWake={canWake} onSent={refetch} />)
          : <Silent checked={checked} busy={pulling} retry={() => void pull()} wake={onWake} waking={wake.isPending} problem={wake.isError ? wake.error.message : null} />}
      </Dock>
    </Scenery>
    </View>
    {touring && <Tour stops={stops} moved={query.dataUpdatedAt} onEnd={() => router.setParams({ tour: undefined })} />}
    </View>
  );
}

const AFTER = { sleep: "asleep", shutdown: "off", restart: "restarting" } as const satisfies Record<Action, State>;

/** The last check with the action this phone just sent, or just took back. */
function withSent(checked: Checked, sent: Sent | null): Checked {
  if (sent?.at === checked.memory.sent?.at || (checked.state !== "on" && checked.state !== "leaving")) return checked;
  return { ...checked, state: sent && !sent.gone ? "leaving" : "on", memory: { ...checked.memory, sent } };
}

function Leaving({ sent, name }: { sent: Sent; name: string }) {
  const left = secondsLeft(sent, useNow(leavesAt(sent)));
  if (sent.action === "sleep") return <Headline overPicture live text="Going to sleep." detail="Everything stays open." />;
  const word = sent.action === "restart" ? "restarts" : "shuts down";
  return left > 0 ? <Headline overPicture text={countdown(left)} detail={`until ${name} ${word}. Windows is warning anyone who's using it.`} />
    : <Headline overPicture live text={`${leaving(sent.action)}.`} detail="Windows is closing everything." />;
}

function LeavingDock({ sent, canCancel, onKept }: { sent: Sent; canCancel: boolean; onKept: () => void }) {
  const left = secondsLeft(sent, useNow(leavesAt(sent)));
  const keep = useMutation({
    mutationFn: keepOn,
    onSettled: onKept,
    onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  });
  const warning = sent.action !== "sleep" && left > 0;
  const title = warning ? (sent.action === "restart" ? "Restarting soon" : "Shutting down soon") : sent.action === "sleep" ? "Waiting for it to fall asleep" : "Waiting for it to go quiet";
  return (
    <>
      <DockText title={title}>
        <View style={{ paddingVertical: 8 }}><Bar label={title} from={sent.at} to={warning ? leavesAt(sent) : undefined} /></View>
        {keep.isError && <DockLine tone="danger">{keep.error.message}</DockLine>}
      </DockText>
      {canCancel && warning && <Keys><Key tone="main" label="Keep it on" icon={(ink) => <Sun size={19} color={ink} />} busy={keep.isPending} disabled={left <= 1} onPress={() => keep.mutate()} /></Keys>}
    </>
  );
}

function detailOf({ state, memory, status, problem, at }: Checked): string {
  const since = memory.sent ? `Since ${clock(memory.sent.at, at)}. ` : "";
  const details: Record<Exclude<State, "on" | "leaving">, string> = {
    asleep: `${since}Everything stays open.`,
    off: `${since || "It was set to shut down when everything finished. "}Windows needs to start and log in before it answers.`,
    restarting: "It usually answers again in a few minutes.",
    waking: "Request sent. Waiting for the PC to answer.",
    "not-woken": "The PC didn't answer in 3 minutes. It may have no power, or be waiting at the Windows login.",
    "no-answer": "The problem seems to be the PC.",
    "tailscale-off": "Turn it on to reach your PC again.",
    "no-internet": "This phone is offline. The PC may still be on.",
    problem: problem ?? "Something went wrong.",
  };
  if (state === "leaving") return "";
  if (state !== "on") return details[state];
  if (memory.stayed) return `${stayedText(memory.stayed.action)}.`;
  const up = status?.health ? `For ${duration(status.health.uptimeSeconds)}. ` : "";
  return `${up}${status ? `${idleText(status)}.` : ""}`;
}

const gb = (value: number) => `${value >= 10 ? Math.round(value) : value.toFixed(1)} GB`;

function Live({ pair, status, quick, onChange }: { pair: PhonePair; status: PhoneStatus; quick: RefObject<Spot | null>; onChange: () => void }) {
  const { health } = status;
  const paper = usePaper();
  const hidden = hiddenStore.use() ?? [];
  const [withAgents, withProjects] = [shows("agents", hidden), shows("projects", hidden)];
  const asks = withAgents ? status.asks : [];
  const projects = withProjects ? status.projects ?? [] : [];
  // An agent whose question is already at the top isn't listed twice.
  const agents = withAgents ? status.agents.filter(({ chats }) => !chats?.length || !chats.every(({ link }) => asks.some((ask) => ask.link === link))) : [];
  useIcons([...asks, ...agents, ...projects].map(({ icon }) => icon));
  const noAgents = withAgents && status.agents.length === 0;
  const nothing = withProjects && status.scanning ? "Looking for projects…" : withProjects && status.projects === null ? "Couldn't look for projects this time."
    : withProjects ? (noAgents ? "No agent in the last hour, and nothing running in WSL." : withAgents ? null : "Nothing running in WSL.") : noAgents ? "No agent in the last hour." : null;
  return (
    <View style={{ paddingHorizontal: 16, gap: 10 }}>
      <NewVersion />
      {asks.length > 0 && (
        <Card>
          {asks.map((ask, i) => (
            <Press key={ask.link} onPress={() => openChat(ask)}>
              <Row first={i === 0} titleLines={4} lines={2} icon={<ProjectIcon name={ask.project || ask.title} icon={ask.icon} />} title={ask.question} detail={askLine(ask)}
                end={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Now asks label={false} /><ExternalLink size={18} color={paper.textSoft} /></View>} />
            </Press>
          ))}
        </Card>
      )}
      <View ref={quick} collapsable={false}><Quick pair={pair} status={status} onChange={onChange} /></View>
      {health && shows("stats", hidden) && (
        <Card style={{ flexDirection: "row", paddingHorizontal: 18, paddingVertical: 15, gap: 12 }}>
          <Figure value={gb(health.diskTotalGb - health.diskUsedGb)} label="free on disk" low={health.diskUsedGb / health.diskTotalGb >= 0.9} />
          <Figure value={gb(health.memUsedGb)} label="of memory" low={health.memUsedGb / health.memTotalGb >= 0.9} />
          <Figure value={`${health.cpu}%`} label="of CPU" low={health.cpu >= 90} />
        </Card>
      )}
      <Controls pair={pair} status={status} />
      {(agents.length > 0 || projects.length > 0 || nothing) && <Card>
        {agents.map((agent, i) => {
          const tap = tapOf(agent);
          const asks = agent.chats?.some(({ state }) => state === "waiting") ?? false;
          const row = (
            <Row first={i === 0} icon={<ProjectIcon name={agent.repo ?? agent.project} icon={agent.icon} />} title={agent.repo ?? agent.project} detail={agentLine(agent)}
              end={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>{(asks || isWorking(agent.idleSeconds)) && <Now asks={asks} />}{tap && <ChevronRight size={20} color={paper.textSoft} />}</View>} />
          );
          const key = agent.id ?? `${agent.tool}:${agent.project}:${i}`;
          return tap ? <Press key={key} onPress={tap}>{row}</Press> : <Fragment key={key}>{row}</Fragment>;
        })}
        {projects.map((project, i) => <Row key={project.port} first={i === 0 && agents.length === 0} icon={<ProjectIcon name={project.repo ?? project.name} icon={project.icon} />} title={project.repo ?? project.name} detail={project.ref ? `Running on ${project.ref}` : "Running"} end={<Text kind="small">{`:${project.port}`}</Text>} />)}
        {nothing && projects.length === 0 && <Text kind="small" style={[{ paddingHorizontal: 18, paddingVertical: 15 }, agents.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: paper.line }]}>{nothing}</Text>}
      </Card>}
    </View>
  );
}

/** A version that can't come over the air. Closing it hides it here until the next one; Settings keeps it. */
function NewVersion() {
  const paper = usePaper();
  const apk = useNewApk();
  const skipped = skippedStore.use();
  const shown = apk && skipped !== undefined && skipped !== apk.version ? apk.version : null;
  useEffect(() => { if (shown) void sawNewVersion(shown); }, [shown]);
  if (!apk || !shown) return null;
  return (
    <Card style={{ flexDirection: "row", alignItems: "center" }}>
      <View style={{ flex: 1 }}>
        <Press onPress={() => openApk(apk)}><Row first lines={2} icon={<Download size={20} color={paper.accent} />} title={`Elsewhere ${apk.version} is out`} detail="Tap to download, then open the file" /></Press>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Not now" onPress={() => void skippedStore.save(apk.version)} android_ripple={{ color: `${paper.accent}22` }} style={{ width: 52, alignSelf: "stretch", alignItems: "center", justifyContent: "center" }}><X size={18} color={paper.textSoft} /></Pressable>
    </Card>
  );
}

function Figure({ value, label, low }: { value: string; label: string; low: boolean }) {
  const paper = usePaper();
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={{ fontWeight: font.bold, fontSize: 19, lineHeight: 25, letterSpacing: -0.4, color: low ? paper.warning : paper.text }}>{value}</Text>
      <Text kind="small">{label}</Text>
    </View>
  );
}

function KeepOn({ pair, onDone }: { pair: PhonePair; onDone: () => void }) {
  const keep = useMutation({ mutationFn: () => stayOn(pair), onSettled: onDone });
  return (
    <>
      {keep.isError && <DockText title="That didn't work"><DockLine tone="danger">{keep.error.message}</DockLine></DockText>}
      <Keys><Key tone="main" label="Keep it on" icon={(ink) => <Sun size={19} color={ink} />} busy={keep.isPending} onPress={() => keep.mutate()} /></Keys>
    </>
  );
}

/** The PC isn't answering: what this phone can tell about why, and what helps. */
function Silent({ checked, busy, retry, wake, waking, problem }: { checked: Checked; busy: boolean; retry: () => void; wake: () => void; waking: boolean; problem: string | null }) {
  const { state, memory, at } = checked;
  const paper = usePaper();
  const [failed, setFailed] = useState<string | null>(null);
  const alexa = wakeStore.use();
  const open = (url: string, name: string) => void Linking.openURL(url).then(() => setFailed(null), () => setFailed(`${name} didn't open. Open it yourself.`));
  const again = <Key tone={state === "no-internet" ? "main" : "plain"} label="Try again" busy={busy} onPress={retry} />;
  const wakeKey = <Key tone="main" label="Wake the PC" icon={(ink) => <Sun size={19} color={ink} />} busy={waking} onPress={wake} />;
  const message = problem ?? failed;
  const error = message && <View style={{ paddingHorizontal: 14, paddingTop: 10 }} accessibilityLiveRegion="polite"><DockLine tone="danger">{message}</DockLine></View>;

  if (state === "waking") return <Waiting since={memory.wakeAt ?? at} />;
  if (state === "restarting") return <><DockText title="Waiting for it to come back"><View style={{ paddingVertical: 8 }}><Bar label="Waiting for the PC to come back" from={at} /></View></DockText><Keys>{again}</Keys></>;
  if (state === "tailscale-off") return <TailscaleOff again={again} />;
  if (state === "problem") return <Keys>{again}<Key tone="main" label="Pair again" onPress={() => router.push("/pair")} /></Keys>;
  if (state === "asleep") return <>{error}<Keys>{wakeKey}</Keys></>;
  if (state === "off") return <>{error}<Keys>{again}<Key tone="main" label="Turn it on" icon={(ink) => <PowerIcon size={19} color={ink} />} busy={waking} onPress={wake} /></Keys></>;
  if (state === "not-woken") return <>{error}<Keys>{alexa && <Key label="Open Alexa" onPress={() => open("alexa://", "Alexa")} />}<Key tone="main" label="Try again" icon={(ink) => <RotateCcw size={19} color={ink} />} busy={waking} onPress={wake} /></Keys></>;
  if (state !== "no-answer") return <Keys>{again}</Keys>;
  return (
    <>
      <View>
        <Row lines={2} first icon={<Check size={20} color={paper.accent} />} title="Phone's internet" detail="Working" />
        <Row lines={2} icon={<Check size={20} color={paper.accent} />} title="Tailscale on this phone" detail="On" />
        <Row lines={2} icon={<X size={20} color={paper.warning} />} title={memory.name ?? "Your PC"} detail={memory.seenAt ? `No answer. Last seen ${clock(memory.seenAt, at)}` : "No answer. It may be asleep or off."} />
      </View>
      {error}
      <Keys>{again}{wakeKey}</Keys>
    </>
  );
}

/** Turns Tailscale on from here. Opening it is the way out when it refuses, for example because it's logged out. */
function TailscaleOff({ again }: { again: ReactNode }) {
  const { busy, error, missing } = useTailscale();
  useEffect(() => forgetTailscaleError, []);
  const open = () => void (native?.openTailscale() || Linking.openURL("https://play.google.com/store/apps/details?id=com.tailscale.ipn").catch(() => {}));
  if (busy) return <DockText title="Turning Tailscale on"><View style={{ paddingVertical: 8 }}><Bar label="Turning Tailscale on" from={0} /></View></DockText>;
  return (
    <>
      {error && <DockText title="That didn't work"><DockLine tone="danger">{error}</DockLine></DockText>}
      <Keys>
        {error ? <Key label={missing ? "Get Tailscale" : "Open Tailscale"} onPress={open} /> : again}
        <Key tone="main" label={error ? "Try again" : "Turn it on"} icon={(ink) => <PowerIcon size={19} color={ink} />} onPress={() => void turnOnTailscale()} />
      </Keys>
    </>
  );
}

function Waiting({ since }: { since: number }) {
  const passed = Math.min(WAKE_MS, Math.max(0, useNow(since) - since));
  return (
    <View style={{ padding: 14, gap: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text kind="strong">{`Waiting for ${Math.round(passed / 1000)} s`}</Text>
        <Text kind="small">{`up to ${WAKE_MS / 60_000} min`}</Text>
      </View>
      <Bar label="Waiting for the PC to wake" from={since} to={since + WAKE_MS} />
    </View>
  );
}
