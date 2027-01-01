import { parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { ScanLine } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { getStatus } from "../src/api";
import { EMPTY } from "../src/state";
import { memoryStore, pairStore, welcomedStore } from "../src/pair";
import { Field } from "../src/Field";
import { Dock, DockLine, DockText, Headline, Key, Keys, Scenery, TopBar } from "../src/ui";
import { useScanner } from "../src/useScanner";

/** Opened by the first run and by elsewhere://pair links. A link never pairs by itself: it only fills this screen. */
export default function Pair() {
  const link = useLocalSearchParams<{ host?: string; port?: string; token?: string }>();
  const [code, setCode] = useState("");
  const [dropped, setDropped] = useState(false);
  const { scanned, problem: scanError, pasting, paste, scan, reset } = useScanner(parsePairLink, "That isn't an Elsewhere pairing code.");
  const linked = link.host && !dropped ? parsePairLink(`elsewhere://pair?host=${link.host}&port=${link.port}&token=${link.token}`) : null;
  const found = scanned ?? parsePairLink(code) ?? linked;
  const invalid = code.trim() !== "" && parsePairLink(code) === null;

  const pair = useMutation({
    mutationFn: async (next: PhonePair) => {
      await getStatus(next);
      await memoryStore.save(EMPTY);
      await pairStore.save(next);
    },
    // The first time, it goes on to what this phone should show.
    onSuccess: async () => router.replace((await welcomedStore.load()) ? "/" : "/setup"),
  });

  const cancel = () => {
    pair.reset();
    reset();
    setCode("");
    setDropped(true);
  };
  const problem = scanError ?? (invalid ? "This isn't a valid pairing link." : null);

  return (
    <Scenery>
      <TopBar name="Elsewhere" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
          {found ? <Headline overPicture text="Found your PC." detail={found.host} /> : <Headline overPicture text="Your PC, from anywhere." detail="See what it's doing and control its power, over Tailscale." />}
        </ScrollView>
        <Dock>
          {found ? (
            <>
              <DockText title="Pair this phone?">
                <DockLine>Only if you made this code yourself. This phone will be able to put the PC to sleep, restart it and shut it down.</DockLine>
                {pair.isError && <DockLine tone="danger">{`${pair.error.message} Check that Tailscale is on in this phone and that the PC is awake.`}</DockLine>}
              </DockText>
              <Keys><Key label="Cancel" disabled={pair.isPending} onPress={cancel} /><Key tone="main" label="Pair" busy={pair.isPending} onPress={() => pair.mutate(found)} /></Keys>
            </>
          ) : (
            <>
              {(pasting || problem) && (
                <View style={{ paddingHorizontal: 6, paddingTop: 6, gap: 8 }}>
                  {pasting && <Field label="Pairing link" value={code} onChange={setCode} placeholder="elsewhere://pair?…" secret autoFocus />}
                  {problem && <DockLine tone="danger">{problem}</DockLine>}
                </View>
              )}
              <Keys><Key tone="main" label="Scan the code" icon={(ink) => <ScanLine size={19} color={ink} />} onPress={() => void scan()} /></Keys>
              {!pasting && <Keys><Key label="Paste the link" onPress={paste} /></Keys>}
            </>
          )}
        </Dock>
      </KeyboardAvoidingView>
    </Scenery>
  );
}
