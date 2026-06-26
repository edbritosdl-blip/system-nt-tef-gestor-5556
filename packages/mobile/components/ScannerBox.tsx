import { useState, useRef } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Platform,
} from "react-native";
import { COLORS } from "../lib/theme";
import { useWedgeScanner } from "../lib/scanner";

// Câmera é nativa apenas — import condicional p/ evitar crash na web
let CameraView: any = null;
let useCameraPermissions: any = () => [null, () => {}];
if (Platform.OS !== "web") {
  const cam = require("expo-camera");
  CameraView = cam.CameraView;
  useCameraPermissions = cam.useCameraPermissions;
}

type Props = {
  onScan: (code: string) => void;
  hint?: string;
  manualPlaceholder?: string;
};

export function ScannerBox({ onScan, hint, manualPlaceholder }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState("");
  const lastRef = useRef<string>("");

  // Scanner físico (wedge) sempre ativo em paralelo
  const wedge = useWedgeScanner((code) => {
    onScan(code);
  });

  const handleCamera = (result: { data: string }) => {
    if (result.data === lastRef.current) return;
    lastRef.current = result.data;
    onScan(result.data);
    setTimeout(() => { lastRef.current = ""; }, 2500);
  };

  return (
    <View style={styles.wrap}>
      {/* Input invisível do scanner físico */}
      {Platform.OS !== "web" && (
        <TextInput
          ref={wedge.ref}
          {...wedge.inputProps}
          style={styles.hiddenInput}
        />
      )}

      {Platform.OS !== "web" && scanning && permission?.granted ? (
        <View style={styles.cameraWrapper}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "code128", "code39", "qr", "upc_a", "upc_e", "itf14"] }}
            onBarcodeScanned={handleCamera}
          >
            <View style={styles.overlay}>
              <View style={styles.frame} />
              <Text style={styles.scanHint}>{hint ?? "Aponte para o código de barras"}</Text>
            </View>
          </CameraView>
          <TouchableOpacity style={styles.cancelScan} onPress={() => { setScanning(false); wedge.refocus(); }}>
            <Text style={styles.cancelScanText}>Fechar câmera</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.buttons}>
          {Platform.OS !== "web" && (
            <TouchableOpacity
              style={styles.camBtn}
              onPress={async () => {
                if (!permission?.granted) await requestPermission();
                setScanning(true);
              }}
            >
              <Text style={styles.camBtnText}>📷 Abrir câmera</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.wedgeNote}>🔫 Leitor físico ativo — bipe direto</Text>
          <View style={styles.manualRow}>
            <TextInput
              style={styles.manualInput}
              value={manual}
              onChangeText={setManual}
              placeholder={manualPlaceholder ?? "Digitar código manualmente"}
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => { if (manual.trim()) { onScan(manual.trim()); setManual(""); } }}
            />
            <TouchableOpacity
              style={styles.manualBtn}
              onPress={() => { if (manual.trim()) { onScan(manual.trim()); setManual(""); } }}
            >
              <Text style={styles.manualBtnText}>OK</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  hiddenInput: { height: 1, width: 1, opacity: 0, position: "absolute" },
  cameraWrapper: { borderRadius: 18, overflow: "hidden", height: 300 },
  camera: { flex: 1 },
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.35)" },
  frame: { width: 240, height: 150, borderWidth: 3, borderColor: COLORS.orange, borderRadius: 12 },
  scanHint: { color: "#fff", marginTop: 14, fontWeight: "600", fontSize: 13 },
  cancelScan: { position: "absolute", bottom: 14, alignSelf: "center", backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 22, paddingVertical: 10, borderRadius: 22 },
  cancelScanText: { color: "#fff", fontWeight: "600" },
  buttons: { gap: 12 },
  camBtn: { backgroundColor: COLORS.brown, borderRadius: 14, padding: 16, alignItems: "center" },
  camBtnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  wedgeNote: { textAlign: "center", color: COLORS.textMuted, fontSize: 12, fontWeight: "600" },
  manualRow: { flexDirection: "row", gap: 8 },
  manualInput: { flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: COLORS.text },
  manualBtn: { backgroundColor: COLORS.orange, borderRadius: 12, paddingHorizontal: 20, justifyContent: "center" },
  manualBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
