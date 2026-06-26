import { useState, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView,
  Platform, ActivityIndicator, Alert, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { COLORS } from "../../lib/theme";
import { signIn } from "../../lib/auth";
import { getServerUrl, clearServerUrl, getDepositante, setDepositante } from "../../lib/config";
import { apiClient } from "../../lib/client";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [serverUrl, setServerUrlState] = useState("");
  const [depositantes, setDepositantes] = useState<any[]>([]);
  const [step, setStep] = useState<"login" | "depositante">("login");

  useEffect(() => {
    getServerUrl().then((v) => setServerUrlState(v ?? ""));
  }, []);

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert("Atenção", "Preencha e-mail e senha.");
      return;
    }
    setLoading(true);
    try {
      await signIn(email.trim(), password);
      // Carrega depositantes para seleção
      const data = await apiClient.get("/depositantes");
      const deps: any[] = (data?.depositantes ?? data ?? []).filter((d: any) => d.ativo !== false);
      const saved = await getDepositante();
      if (deps.length === 0) {
        router.replace("/(tabs)/dashboard");
      } else if (deps.length === 1) {
        await setDepositante(deps[0].id, deps[0].nomeFantasia ?? deps[0].razaoSocial ?? deps[0].nome ?? "Depositante");
        router.replace("/(tabs)/dashboard");
      } else if (saved) {
        router.replace("/(tabs)/dashboard");
      } else {
        setDepositantes(deps);
        setStep("depositante");
      }
    } catch (e: any) {
      Alert.alert("Erro", e?.message ?? "Falha ao entrar.");
    } finally {
      setLoading(false);
    }
  };

  const pickDepositante = async (d: any) => {
    await setDepositante(d.id, d.nomeFantasia ?? d.razaoSocial ?? d.nome ?? "Depositante");
    router.replace("/(tabs)/dashboard");
  };

  const trocarServidor = async () => {
    await clearServerUrl();
    router.replace("/config");
  };

  if (step === "depositante") {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <ScrollView contentContainerStyle={styles.depScroll}>
          <Text style={styles.depTitle}>Selecione o Depositante</Text>
          <Text style={styles.depSub}>Escolha o CNPJ / armazém em que vai operar</Text>
          {depositantes.map((d) => (
            <TouchableOpacity key={d.id} style={styles.depCard} onPress={() => pickDepositante(d)}>
              <View style={styles.depIcon}><Text style={{ fontSize: 20 }}>🏢</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.depNome}>{d.nomeFantasia ?? d.razaoSocial ?? d.nome}</Text>
                {d.cnpj && <Text style={styles.depCnpj}>{d.cnpj}</Text>}
              </View>
              <Text style={styles.depArrow}>›</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.logoBox}><Text style={styles.logoIcon}>📦</Text></View>
          <Text style={styles.brand}>NT-TEF</Text>
          <Text style={styles.brandSub}>Coletor RF</Text>

          <View style={styles.card}>
            <Text style={styles.label}>E-mail</Text>
            <TextInput
              style={styles.input} value={email} onChangeText={setEmail}
              keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
              placeholder="seu@email.com" placeholderTextColor="#9ca3af"
            />
            <Text style={styles.label}>Senha</Text>
            <TextInput
              style={styles.input} value={password} onChangeText={setPassword}
              secureTextEntry placeholder="••••••••" placeholderTextColor="#9ca3af"
            />
            <TouchableOpacity style={[styles.button, loading && { opacity: 0.6 }]} onPress={handleLogin} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Entrar</Text>}
            </TouchableOpacity>
          </View>

          <TouchableOpacity onPress={trocarServidor} style={styles.serverRow}>
            <Text style={styles.serverLabel}>Servidor: </Text>
            <Text style={styles.serverUrl} numberOfLines={1}>{serverUrl || "não configurado"}</Text>
          </TouchableOpacity>
          <Text style={styles.trocar} onPress={trocarServidor}>Trocar servidor</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.brown },
  scroll: { padding: 24, flexGrow: 1, justifyContent: "center" },
  logoBox: { width: 68, height: 68, borderRadius: 18, backgroundColor: COLORS.orange, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  logoIcon: { fontSize: 30 },
  brand: { fontSize: 28, fontWeight: "900", color: "#fff", textAlign: "center", marginTop: 12, letterSpacing: 1 },
  brandSub: { fontSize: 14, fontWeight: "700", color: COLORS.orange, textAlign: "center", marginTop: 2, letterSpacing: 2, marginBottom: 26 },
  card: { backgroundColor: "#fff", borderRadius: 22, padding: 24 },
  label: { fontSize: 12, fontWeight: "700", color: COLORS.text, marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: COLORS.text, backgroundColor: "#FAF7F2" },
  button: { backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 15, alignItems: "center", marginTop: 20 },
  buttonText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  serverRow: { flexDirection: "row", justifyContent: "center", marginTop: 22, paddingHorizontal: 20 },
  serverLabel: { color: "#C9B6A0", fontSize: 12 },
  serverUrl: { color: "#E7D8C5", fontSize: 12, fontWeight: "600", flexShrink: 1 },
  trocar: { color: COLORS.orange, fontSize: 13, fontWeight: "700", textAlign: "center", marginTop: 8 },
  depScroll: { padding: 20, paddingTop: 40 },
  depTitle: { fontSize: 22, fontWeight: "900", color: "#fff", textAlign: "center" },
  depSub: { fontSize: 13, color: "#C9B6A0", textAlign: "center", marginTop: 6, marginBottom: 24 },
  depCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 16, padding: 16, marginBottom: 12, gap: 12 },
  depIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.cream, alignItems: "center", justifyContent: "center" },
  depNome: { fontSize: 15, fontWeight: "700", color: COLORS.text },
  depCnpj: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  depArrow: { fontSize: 28, color: COLORS.orange, fontWeight: "300" },
});
