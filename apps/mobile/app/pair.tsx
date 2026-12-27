import { parsePairLink, type PhonePair } from "@vmc/shared/phone";
import { useMutation } from "@tanstack/react-query";
import { CameraView } from "expo-camera";
import { router, useLocalSearchParams } from "expo-router";
import { ScanLine } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getStatus } from "../src/api";
import { savePair } from "../src/pair";
import mascot from "../assets/mascot.png";
import { color, font } from "../src/theme";
import { Button, Card, Text } from "../src/ui";

/** Opened by the first run and by elsewhere://pair links. A link never pairs by itself: it only fills this screen. */
export default function Pair() {
  const insets = useSafeAreaInsets();
  const link = useLocalSearchParams<{ host?: string; port?: string; token?: string }>();
  const [code, setCode] = useState("");
  const [scanned, setScanned] = useState<PhonePair | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const linked = link.host ? parsePairLink(`elsewhere://pair?host=${link.host}&port=${link.port}&token=${link.token}`) : null;
  const found = scanned ?? parsePairLink(code) ?? linked;
  const invalid = code.trim() !== "" && parsePairLink(code) === null;

  const pair = useMutation({
    mutationFn: async (next: PhonePair) => {
      await getStatus(next);
      await savePair(next);
    },
    onSuccess: () => router.replace("/"),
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
    const failed = () => setScanError("The scanner didn't open. Paste the pairing link instead.");
    if (!CameraView.isModernBarcodeScannerAvailable) return failed();
    // Going back from the scanner is reported as an error too.
    await CameraView.launchScanner({ barcodeTypes: ["qr"] }).catch((error: unknown) => { if (!/cancel/i.test(String(error))) failed(); });
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}>
      <View style={[styles.hero, { paddingTop: insets.top + 32 }]}>
        <Image source={mascot} style={styles.mascot} accessible={false} />
        <Text kind="display" accessibilityRole="header" style={{ color: color.onForest }}>Pair your PC</Text>
        <Text style={{ color: color.onForestSoft, textAlign: "center" }}>See what your PC is doing and control its power, over Tailscale.</Text>
      </View>
      <View style={{ padding: 16, gap: 14 }}>
        {found ? (
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ gap: 4 }}>
              <Text kind="strong">{`PC found at ${found.host}`}</Text>
              <Text kind="small">Pair only if you made this code yourself. This phone will be able to put the PC to sleep, restart it and shut it down.</Text>
              {pair.isError && <Text kind="small" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{`${pair.error.message} Check that Tailscale is on in this phone and that the PC is awake.`}</Text>}
            </View>
            <Button tone="primary" label="Pair this phone" busy={pair.isPending} onPress={() => pair.mutate(found)} />
          </Card>
        ) : null}
        <Button tone={found ? "outline" : "primary"} label={found ? "Scan another code" : "Scan the code"} icon={<ScanLine size={18} color={found ? color.accent : "white"} />} onPress={() => void scan()} />
        <View style={{ gap: 6 }}>
          <Text kind="small" nativeID="paste-label">Or paste the pairing link</Text>
          <TextInput accessibilityLabelledBy="paste-label" value={code} onChangeText={(text) => { setScanned(null); setCode(text); }} placeholder="elsewhere://pair?…" placeholderTextColor={color.textSoft} autoCapitalize="none" autoCorrect={false} secureTextEntry style={styles.input} />
          {(invalid || scanError) && <Text kind="small" accessibilityLiveRegion="polite" style={{ color: color.danger }}>{scanError ?? "This isn't a valid pairing link."}</Text>}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.forest, alignItems: "center", gap: 8, paddingHorizontal: 28, paddingBottom: 32, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  mascot: { width: 104, height: 104, borderRadius: 26, marginBottom: 8 },
  input: { minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.card, paddingHorizontal: 14, fontFamily: font.regular, fontSize: 15, color: color.text },
});
