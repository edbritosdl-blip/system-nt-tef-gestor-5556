import { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { COLORS } from "../../lib/theme";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";
import { getServerUrl, clearServerUrl, clearDepositante } from "../../lib/config";
import { signOut } from "../../lib/auth";
import { queueCount, syncQueue, getQueue } from "../../lib/offline-queue";

export default function Mais() {
  const dep = useDepositante();
  const user = useUser();
  const [server, setServer] = useState("");
  const [pendentes, setPendentes] = useState(0);
  const [sincronizando, setSincronizando] = useState(false);

  useEffect(() => {
    getServerUrl().then((v) => setServer(v ?? ""));
    queueCount().then(setPendentes);
  }, []);

  const alertasQ = useQuery({
    queryKey: ["alertas", dep?.id],
    queryFn: () => apiClient.get("/produtos/alertas", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });
  const tarefasQ = useQuery({
    queryKey: ["tarefas-minhas", dep?.id],
    queryFn: () => apiClient.get("/tarefas-coletor/minhas", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const alertas: any[] = alertasQ.data?.alertas ?? [];
  const tarefas: any[] = tarefasQ.data?.tarefas ?? [];

  const sincronizar = async () => {
    setSincronizando(true);
    const r = await syncQueue();
    setSincronizando(false);
    setPendentes(await queueCount());
    Alert.alert("Sincronização", `${r.sucesso} enviado(s), ${r.falhas} pendente(s).`);
  };

  const sair = () => {
    Alert.alert("Sair", "Deseja sair da sua conta?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Sair", style: "destructive", onPress: async () => { await signOut(); router.replace("/(auth)/login"); } },
    ]);
  };

  const trocarDepositante = async () => {
    await clearDepositante();
    await signOut();
    router.replace("/(auth)/login");
  };

  const trocarServidor = () => {
    Alert.alert("Trocar servidor", "Isso encerrará a sessão. Continuar?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Continuar", onPress: async () => { await signOut(); await clearServerUrl(); await clearDepositante(); router.replace("/config"); } },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Perfil */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}><Text style={{ fontSize: 24 }}>👤</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>{user?.name ?? user?.email ?? "Operador"}</Text>
          <Text style={styles.profileRole}>{(user?.role ?? "operador").toUpperCase()} · {dep?.nome}</Text>
        </View>
      </View>

      {/* Relatórios simples */}
      <Text style={styles.sectionTitle}>📊 Relatórios simples</Text>
      <View style={styles.statRow}>
        <View style={styles.statCard}><Text style={styles.statNum}>{tarefas.length}</Text><Text style={styles.statLabel}>Tarefas pendentes</Text></View>
        <View style={styles.statCard}><Text style={[styles.statNum, { color: COLORS.red }]}>{alertas.length}</Text><Text style={styles.statLabel}>Abaixo do mínimo</Text></View>
      </View>
      {alertas.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>⚠️ Itens em alerta de estoque</Text>
          {alertas.slice(0, 8).map((a) => (
            <View key={a.id} style={styles.alertRow}>
              <Text style={styles.alertNome} numberOfLines={1}>{a.descricao}</Text>
              <Text style={styles.alertQtd}>{a.estoqueAtual ?? 0}/{a.estoqueMinimo ?? 0}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Fila offline */}
      <Text style={styles.sectionTitle}>📡 Sincronização</Text>
      <TouchableOpacity style={styles.actionRow} onPress={sincronizar} disabled={sincronizando}>
        <Text style={styles.actionEmoji}>🔄</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.actionLabel}>Sincronizar fila offline</Text>
          <Text style={styles.actionSub}>{pendentes} ação(ões) na fila</Text>
        </View>
        {sincronizando ? <ActivityIndicator color={COLORS.orange} /> : <Text style={styles.arrow}>›</Text>}
      </TouchableOpacity>

      {/* Configurações */}
      <Text style={styles.sectionTitle}>⚙️ Conta e servidor</Text>
      <View style={styles.card}>
        <View style={styles.serverInfo}>
          <Text style={styles.serverLabel}>Servidor conectado</Text>
          <Text style={styles.serverUrl} numberOfLines={1}>{server || "—"}</Text>
        </View>
      </View>
      <TouchableOpacity style={styles.actionRow} onPress={trocarDepositante}>
        <Text style={styles.actionEmoji}>🏢</Text>
        <Text style={styles.actionLabel}>Trocar depositante</Text>
        <Text style={styles.arrow}>›</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.actionRow} onPress={trocarServidor}>
        <Text style={styles.actionEmoji}>🌐</Text>
        <Text style={styles.actionLabel}>Trocar servidor</Text>
        <Text style={styles.arrow}>›</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.actionRow, { borderColor: "#FECACA" }]} onPress={sair}>
        <Text style={styles.actionEmoji}>🚪</Text>
        <Text style={[styles.actionLabel, { color: COLORS.red }]}>Sair</Text>
        <Text style={styles.arrow}> </Text>
      </TouchableOpacity>

      <Text style={styles.version}>NT-TEF Coletor RF · v1.0</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  profileCard: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.brown, borderRadius: 16, padding: 16, gap: 12 },
  avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: COLORS.orange, alignItems: "center", justifyContent: "center" },
  profileName: { color: "#fff", fontSize: 16, fontWeight: "800" },
  profileRole: { color: "#E7D8C5", fontSize: 12, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: COLORS.text, marginTop: 12, marginBottom: 2 },
  statRow: { flexDirection: "row", gap: 10 },
  statCard: { flex: 1, backgroundColor: "#fff", borderRadius: 14, padding: 14, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  statNum: { fontSize: 26, fontWeight: "900", color: COLORS.text },
  statLabel: { fontSize: 11, color: COLORS.textMuted, marginTop: 3, textAlign: "center" },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  cardTitle: { fontSize: 13, fontWeight: "800", color: COLORS.text, marginBottom: 8 },
  alertRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  alertNome: { flex: 1, fontSize: 13, color: COLORS.text },
  alertQtd: { fontSize: 13, fontWeight: "800", color: COLORS.red },
  actionRow: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  actionEmoji: { fontSize: 20 },
  actionLabel: { flex: 1, fontSize: 14, fontWeight: "700", color: COLORS.text },
  actionSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  arrow: { fontSize: 24, color: COLORS.orange, fontWeight: "300" },
  serverInfo: {},
  serverLabel: { fontSize: 12, color: COLORS.textMuted },
  serverUrl: { fontSize: 14, fontWeight: "700", color: COLORS.text, marginTop: 2 },
  version: { textAlign: "center", color: COLORS.textMuted, fontSize: 12, marginTop: 16 },
});
