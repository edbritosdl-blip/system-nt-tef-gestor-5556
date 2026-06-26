import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { COLORS } from "../../lib/theme";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser, isSupervisor } from "../../lib/hooks";
import { queueCount } from "../../lib/offline-queue";

export default function Dashboard() {
  const dep = useDepositante();
  const user = useUser();
  const [pendentes, setPendentes] = useState(0);

  const tarefasQ = useQuery({
    queryKey: ["tarefas-minhas", dep?.id],
    queryFn: () => apiClient.get("/tarefas-coletor/minhas", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const alertasQ = useQuery({
    queryKey: ["alertas", dep?.id],
    queryFn: () => apiClient.get("/produtos/alertas", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const aprovQ = useQuery({
    queryKey: ["aprov-count", dep?.id],
    queryFn: () => apiClient.get("/aprovacoes-coletor/pendentes/count", { depositanteId: dep?.id }),
    enabled: !!dep?.id && isSupervisor(user?.role),
  });

  useEffect(() => { queueCount().then(setPendentes); }, [tarefasQ.dataUpdatedAt]);

  const tarefas: any[] = tarefasQ.data?.tarefas ?? [];
  const alertas: any[] = alertasQ.data?.alertas ?? [];
  const aprovCount: number = aprovQ.data?.count ?? 0;

  const refreshing = tarefasQ.isFetching || alertasQ.isFetching;
  const onRefresh = () => { tarefasQ.refetch(); alertasQ.refetch(); aprovQ.refetch(); queueCount().then(setPendentes); };

  const TIPO_LABEL: Record<string, string> = {
    separacao: "Separação", checkout: "Recebimento", inventario: "Inventário",
    ajuste: "Ajuste", movimentacao: "Movimentação", etiqueta: "Etiquetas", consulta: "Consulta",
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.orange} />}>

      {/* Header card */}
      <View style={styles.header}>
        <Text style={styles.hello}>Olá{user?.name ? `, ${user.name.split(" ")[0]}` : ""}!</Text>
        <Text style={styles.depName}>🏢 {dep?.nome ?? "Depositante"}</Text>
        {user?.role && <View style={styles.roleBadge}><Text style={styles.roleText}>{user.role.toUpperCase()}</Text></View>}
      </View>

      {/* KPIs */}
      <View style={styles.kpiRow}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiNum}>{tarefas.length}</Text>
          <Text style={styles.kpiLabel}>Tarefas pendentes</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={[styles.kpiNum, { color: COLORS.red }]}>{alertas.length}</Text>
          <Text style={styles.kpiLabel}>Alertas estoque</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={[styles.kpiNum, { color: pendentes ? COLORS.amber : COLORS.green }]}>{pendentes}</Text>
          <Text style={styles.kpiLabel}>Fila offline</Text>
        </View>
      </View>

      {/* Aprovações pendentes (supervisor/admin) */}
      {isSupervisor(user?.role) && aprovCount > 0 && (
        <TouchableOpacity style={styles.aprovBanner} onPress={() => router.push("/(tabs)/operacoes")}>
          <Text style={styles.aprovText}>⏳ {aprovCount} aprovação(ões) aguardando você</Text>
          <Text style={styles.aprovHint}>Toque para revisar ›</Text>
        </TouchableOpacity>
      )}

      {/* Ações rápidas */}
      <Text style={styles.sectionTitle}>Ações rápidas</Text>
      <View style={styles.quickGrid}>
        <QuickBtn emoji="📦" label="Separação" onPress={() => router.push("/(tabs)/operacoes?abrir=separacao")} />
        <QuickBtn emoji="📥" label="Recebimento" onPress={() => router.push("/(tabs)/operacoes?abrir=checkout")} />
        <QuickBtn emoji="🔍" label="Consulta" onPress={() => router.push("/(tabs)/consulta")} />
        <QuickBtn emoji="🧮" label="Inventário" onPress={() => router.push("/(tabs)/operacoes?abrir=inventario")} />
        <QuickBtn emoji="⚖️" label="Ajuste" onPress={() => router.push("/(tabs)/operacoes?abrir=ajuste")} />
        <QuickBtn emoji="🔄" label="Mover posição" onPress={() => router.push("/(tabs)/operacoes?abrir=movimentacao")} />
      </View>

      {/* Próximas tarefas */}
      <Text style={styles.sectionTitle}>Próximas tarefas</Text>
      {tarefas.length === 0 ? (
        <View style={styles.empty}><Text style={styles.emptyText}>Nenhuma tarefa pendente 🎉</Text></View>
      ) : (
        tarefas.slice(0, 5).map((t) => (
          <TouchableOpacity key={t.id} style={styles.taskCard} onPress={() => router.push("/(tabs)/tarefas")}>
            <View style={[styles.taskDot, t.prioridade >= 2 ? { backgroundColor: COLORS.red } : t.prioridade === 1 ? { backgroundColor: COLORS.amber } : {}]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.taskTitle}>{t.titulo ?? TIPO_LABEL[t.tipo] ?? t.tipo}</Text>
              <Text style={styles.taskSub}>{TIPO_LABEL[t.tipo] ?? t.tipo} · #{t.id}</Text>
            </View>
            <Text style={styles.taskStatus}>{t.status === "em_execucao" ? "Em andamento" : "Pendente"}</Text>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );
}

function QuickBtn({ emoji, label, onPress }: { emoji: string; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.quickBtn} onPress={onPress}>
      <Text style={styles.quickEmoji}>{emoji}</Text>
      <Text style={styles.quickLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  header: { backgroundColor: COLORS.brown, borderRadius: 18, padding: 18 },
  hello: { color: "#fff", fontSize: 20, fontWeight: "800" },
  depName: { color: "#E7D8C5", fontSize: 14, marginTop: 4 },
  roleBadge: { alignSelf: "flex-start", backgroundColor: COLORS.orange, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3, marginTop: 10 },
  roleText: { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  kpiRow: { flexDirection: "row", gap: 10 },
  kpiCard: { flex: 1, backgroundColor: "#fff", borderRadius: 14, padding: 14, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  kpiNum: { fontSize: 26, fontWeight: "900", color: COLORS.text },
  kpiLabel: { fontSize: 11, color: COLORS.textMuted, marginTop: 4, textAlign: "center" },
  aprovBanner: { backgroundColor: "#FEF3C7", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#FCD34D" },
  aprovText: { color: "#92400E", fontWeight: "800", fontSize: 14 },
  aprovHint: { color: "#B45309", fontSize: 12, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: COLORS.text, marginTop: 4 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickBtn: { width: "31%", backgroundColor: "#fff", borderRadius: 14, paddingVertical: 16, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  quickEmoji: { fontSize: 24 },
  quickLabel: { fontSize: 11, fontWeight: "700", color: COLORS.text, marginTop: 6, textAlign: "center" },
  empty: { backgroundColor: "#fff", borderRadius: 14, padding: 24, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted, fontSize: 14 },
  taskCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  taskDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.green },
  taskTitle: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  taskSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  taskStatus: { fontSize: 11, fontWeight: "700", color: COLORS.orange },
});
