import type { PhoneSpace, PhoneSpaceItem } from "@vmc/shared/phone";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Redirect } from "expo-router";
import { Search, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { space as send } from "../src/api";
import { pairStore } from "../src/pair";
import { color } from "../src/theme";
import { BackButton, Card, Dock, DockLine, DockText, Group, Headline, Key, Keys, Press, Row, Scenery, Text, Tick, TopBar } from "../src/ui";
import { lastUsed, size } from "../src/words";

const total = (items: PhoneSpaceItem[]) => items.reduce((sum, item) => sum + item.bytes, 0);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function detailOf(item: PhoneSpaceItem): string {
  if (item.blocked) return item.blocked;
  if (item.kind === "project") return lastUsed(item.lastUsedAt);
  return item.suggested ? "Downloaded again when needed" : "Projects or tests share it, so it may download again soon";
}

/** Clears what a tool can download or build again. Whole projects can only be deleted on the computer. */
export default function Cleanup() {
  const pair = pairStore.use();
  const client = useQueryClient();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const key = ["space", pair?.host];
  const query = useQuery({ queryKey: key, queryFn: () => (pair ? send(pair) : null), refetchInterval: ({ state }) => (state.data?.state === "idle" ? false : 2_000) });
  const start = useMutation({
    mutationFn: async (action: Parameters<typeof send>[1]) => (pair ? send(pair, action) : null),
    onSuccess: (next: PhoneSpace | null, action) => {
      client.setQueryData(key, next);
      setPicked(new Set());
      setAsking(false);
      if (action !== "scan") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    },
    onError: () => {
      setAsking(false);
      void query.refetch();
    },
  });
  if (pair === null) return <Redirect href="/pair" />;

  const space = query.data ?? null;
  const items = space?.scan?.items ?? [];
  const chosen = items.filter((item) => picked.has(item.id) && !item.blocked);
  const suggested = items.filter((item) => item.suggested && !item.blocked);
  const busy = space !== null && space.state !== "idle";
  const problem = start.error?.message ?? query.error?.message ?? space?.problem ?? null;
  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const groups = [{ title: "Downloads", items: items.filter((item) => item.kind === "cache") }, { title: "Dependencies and build files", items: items.filter((item) => item.kind === "project") }].filter((group) => group.items.length > 0);
  const projects = chosen.filter((item) => item.kind === "project").length;
  const caches = chosen.length - projects;

  return (
    <Scenery scene="on" dim>
      <TopBar name="Free up space" action={<BackButton />} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 22, paddingBottom: 12 }}>
        <Headline text={space?.scan ? `${size(space.scan.freeBytes)} free.` : "Make room."} detail={space?.scan ? `Of ${size(space.scan.totalBytes)} in WSL. Your code always stays.` : "Finds downloads and build files in WSL that your tools can bring back. Nothing goes until you choose it."} />
        {space?.result && <Result result={space.result} />}
        {groups.map((group) => (
          <Group key={group.title} title={group.title}>
            {group.items.map((item, i) => (
              <Press key={item.id} role="checkbox" selected={picked.has(item.id) && !item.blocked} disabled={busy || asking || item.blocked !== null} onPress={() => toggle(item.id)}>
                <Row first={i === 0} lines={2} title={item.name} detail={detailOf(item)} end={<View style={{ flexDirection: "row", alignItems: "center", gap: 14, opacity: item.blocked ? 0.5 : 1 }}><Text kind="strong" style={{ fontSize: 15 }}>{size(item.bytes)}</Text><Tick on={picked.has(item.id) && !item.blocked} /></View>} />
              </Press>
            ))}
          </Group>
        ))}
        {space?.scan && !busy && items.length === 0 && <Text style={{ color: color.onDarkSoft, paddingHorizontal: 24 }}>Nothing worth clearing right now.</Text>}
      </ScrollView>
      <Dock scene="on">
        {problem && !busy && <View style={{ paddingHorizontal: 14, paddingTop: 10 }} accessibilityLiveRegion="polite"><DockLine tone="danger">{problem}</DockLine></View>}
        {!space ? (query.isError ? <Keys><Key label="Try again" tone="main" busy={query.isFetching} onPress={() => void query.refetch()} /></Keys> : <DockText title="One moment…" />)
          : space.state === "scanning" ? <Working title="Looking…" detail="Usually under a minute. You can leave this screen." />
          : space.state === "cleaning" ? <Working title="Clearing…" detail="It goes on if you leave this screen or close the app." />
          : asking && space.scan ? (
            <>
              <DockText title={`Clear ${size(total(chosen))}?`}>
                <DockLine>{`${[caches && count(caches, "download cache", "download caches"), projects && `the dependencies and build files of ${count(projects, "project", "projects")}`].filter(Boolean).join(" and ").replace(/^t/, "T")}. Installing or building again brings them back.`}</DockLine>
              </DockText>
              <Keys>
                <Key label="Cancel" disabled={start.isPending} onPress={() => setAsking(false)} />
                <Key tone="danger" label="Clear" icon={(ink) => <Trash2 size={19} color={ink} />} busy={start.isPending} onPress={() => space.scan && start.mutate({ at: space.scan.at, ids: chosen.map((item) => item.id) })} />
              </Keys>
            </>
          ) : chosen.length > 0 ? <Keys><Key label="Choose none" onPress={() => setPicked(new Set())} /><Key tone="main" grow={1.4} label={`Clear ${size(total(chosen))}`} onPress={() => setAsking(true)} /></Keys>
          : (
            <Keys>
              <Key tone={suggested.length > 0 ? "plain" : "main"} label={space.scan ? "Look again" : "Look for files"} icon={(ink) => <Search size={19} color={ink} />} busy={start.isPending} onPress={() => start.mutate("scan")} />
              {suggested.length > 0 && <Key tone="main" grow={1.4} label={`Choose old and unused (${size(total(suggested))})`} disabled={start.isPending} onPress={() => setPicked(new Set(suggested.map((item) => item.id)))} />}
            </Keys>
          )}
      </Dock>
    </Scenery>
  );
}

const Working = ({ title, detail }: { title: string; detail: string }) => <View style={{ paddingBottom: 12 }}><DockText title={title}><DockLine>{detail}</DockLine></DockText></View>;

function Result({ result }: { result: NonNullable<PhoneSpace["result"]> }) {
  return (
    <Card style={{ marginHorizontal: 16 }}>
      <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 18, paddingVertical: 15, gap: 4 }}>
        <Text kind="title">{result.freedBytes > 0 ? `Cleared ${size(result.freedBytes)}` : "Nothing was cleared"}</Text>
        {result.skipped.length > 0 && <Text kind="small">{`Left alone: ${result.skipped.slice(0, 4).map(({ name, reason }) => `${name} (${reason.charAt(0).toLowerCase()}${reason.slice(1)})`).join(", ")}${result.skipped.length > 4 ? `, and ${result.skipped.length - 4} more` : ""}.`}</Text>}
      </View>
    </Card>
  );
}
