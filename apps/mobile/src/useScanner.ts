import { CameraView } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

/** Android's own code scanner, or pasting a link when it doesn't open. `wrong` is said about a code that `parse` doesn't take. */
export function useScanner<T>(parse: (text: string) => T | null, wrong: string) {
  const [scanned, setScanned] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const latest = useRef({ parse, wrong });
  latest.current = { parse, wrong };

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = CameraView.onModernBarcodeScanned(({ data }) => {
      const next = latest.current.parse(data);
      setScanned(next);
      setProblem(next ? null : latest.current.wrong);
    });
    return () => subscription.remove();
  }, []);

  const scan = async () => {
    setProblem(null);
    const failed = () => {
      setPasting(true);
      setProblem("The scanner didn't open. Paste the link instead.");
    };
    if (!CameraView.isModernBarcodeScannerAvailable) return failed();
    // Going back from the scanner is reported as an error too.
    await CameraView.launchScanner({ barcodeTypes: ["qr"] }).catch((error: unknown) => { if (!/cancel/i.test(String(error))) failed(); });
  };
  return { scanned, problem, pasting, paste: () => setPasting(true), scan, reset: () => { setScanned(null); setProblem(null); setPasting(false); } };
}
