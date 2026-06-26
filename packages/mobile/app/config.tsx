import { useEffect, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView,
  Platform, ActivityIndicator, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { COLORS } from "../lib/theme";
import { getServerUrl, setServerUrl, testConnection } from "../lib/config";

export default function ConfigScreen() {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getServerUrl().then((v) => v && setUrl(v));
  }, []);

  const handleTest = async () => {
    if (!url.trim()) return;
    setTesting(true);
    setStatus(null);
    const r = await testConnection(url);
    setStatus({ ok: r.ok, msg: r.message });
    setTesting(false);
  };

  const handleSave = async () => {
    if (!url.trim()) {
      setStatus({ ok: false, msg: "Informe o endereço do servidor." });
      return;
    }
    setSaving(true);
    const r = await testConnection(url);
    if (!r.ok) {
      setStatus({ ok: false, msg: r.message + " Verifique o endereço e tente novamente." });
      setSaving(false);
      return;
    }
    await setServerUrl(url);
    setSaving(false);
    router.replace("/(auth)/login");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.logoBox}>
            <Text style={styles.logoIcon}>📡</Text>
          </View>
          <Text style={styles.brand}>NT-TEF</Text>
          <Text style={styles.brandSub}>Coletor RF</Text>
          <Text style={styles.intro}>
            Conecte-se ao seu Gestor de Estoque NT-TEF. Informe o endereço onde o
            sistema está hospedado.
          </Text>

          <View style={styles.card}>
            <Text style={styles.label}>Endereço do servidor (Gestor)</Text>
            <TextInput
              style={styles.input}
              value={url}
              onChangeText={(t) => { setUrl(t); setStatus(null); }}
              placeholder="https://seu-dominio.com.br"
              placeholderTextColor="#9ca3af"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Text style={styles.hint}>
              Ex.: https://gestor.suaempresa.com.br — sem barra no final.
            </Text>

            {status && (
              <View style={[styles.statusBox, { backgroundColor: status.ok ? "#ECFDF5" : "#FEF2F2" }]}>
                <Text style={{ color: status.ok ? COLORS.green : COLORS.red, fontWeight: "600", fontSize: 13 }}>
                  {status.ok ? "✅ " : "⚠️ "}{status.msg}
                </Text>
              </View>
            )}

            <TouchableOpacity style={styles.testBtn} onPress={handleTest} disabled={testing}>
              {testing ? <ActivityIndicator color={COLORS.orange} /> : <Text style={styles.testBtnText}>Testar conexão</Text>}
            </TouchableOpacity>

            <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Salvar e continuar</Text>}
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>
            O Coletor não armazena dados próprios: todas as operações são feitas
            diretamente no Gestor NT-TEF.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.brown },
  scroll: { padding: 24, paddingTop: 40, flexGrow: 1, justifyContent: "center" },
  logoBox: { width: 72, height: 72, borderRadius: 20, backgroundColor: COLORS.orange, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  logoIcon: { fontSize: 34 },
  brand: { fontSize: 28, fontWeight: "900", color: "#fff", textAlign: "center", marginTop: 14, letterSpacing: 1 },
  brandSub: { fontSize: 15, fontWeight: "700", color: COLORS.orange, textAlign: "center", marginTop: 2, letterSpacing: 2 },
  intro: { fontSize: 14, color: "#E7D8C5", textAlign: "center", marginTop: 16, marginBottom: 24, lineHeight: 20 },
  card: { backgroundColor: "#fff", borderRadius: 22, padding: 22 },
  label: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: COLORS.text, backgroundColor: "#FAF7F2" },
  hint: { fontSize: 12, color: COLORS.textMuted, marginTop: 6 },
  statusBox: { borderRadius: 10, padding: 12, marginTop: 14 },
  testBtn: { borderWidth: 1.5, borderColor: COLORS.orange, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 16 },
  testBtnText: { color: COLORS.orange, fontWeight: "700", fontSize: 15 },
  saveBtn: { backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 15, alignItems: "center", marginTop: 12 },
  saveBtnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  footer: { fontSize: 12, color: "#C9B6A0", textAlign: "center", marginTop: 24, lineHeight: 18 },
});
