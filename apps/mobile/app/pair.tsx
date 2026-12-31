import { parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import { CameraView } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { ScanLine } from "lucide-react-native";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { getStatus } from "../src/api";
import { EMPTY } from "../src/state";
import { memoryStore, pairStore, welcomedStore } from "../src/pair";
import { Field } from "../src/Field";
import { Dock, DockLine, DockText, Headline, Key, Keys, Scenery, TopBar } from "../src/ui";

/** Opened by the first run and by elsewhere://pair links. A link never pairs by itself: it only fills this screen. */
export default function Pair() {
  const link = useLocalSearchParams<{ host?: string; port?: string; token?: string }>();
  const [code, setCode] = useState("");
  const [pasting, setPasting] = useState(false);
  const [scanned, setScanned] = useState<PhonePair | null>(null);
  const [dropped, setDropped] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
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

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = CameraView.onModernBarcodeScanned(({ data }) => {
      const next = parsePairLink(data);
      setScanned(next);
      setScanError(next ? null : "That isn't an Elsewhere pairing code.");
    });
    return () => subscription.remove();
  }, []);

  const scan = async () => {
    setScanError(null);
    const failed = () => {
      setPasting(true);
      setScanError("The scanner didn't open. Paste the pairing link instead.");
    };
    if (!CameraView.isModernBarcodeScannerAvailable) return failed();
    // Going back from the scanner is reported as an error too.
    await CameraView.launchScanner({ barcodeTypes: ["qr"] }).catch((error: unknown) => { if (!/cancel/i.test(String(error))) failed(); });
  };
  const cancel = () => {
    pair.reset();
    setScanned(null);
    setCode("");
    setDropped(true);
  };
  const problem = scanError ?? (invalid ? "This isn't a valid pairing link." : null);

  return (
    <Scenery scene="on">
      <TopBar name="Elsewhere" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
          {found ? <Headline text="Found your PC." detail={found.host} /> : <Headline text="Your PC, from anywhere." detail="See what it's doing and control its power, over Tailscale." />}
        </ScrollView>
        <Dock scene="on">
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
              {!pasting && <Keys><Key label="Paste the link" onPress={() => setPasting(true)} /></Keys>}
            </>
          )}
        </Dock>
      </KeyboardAvoidingView>
    </Scenery>
  );
}
