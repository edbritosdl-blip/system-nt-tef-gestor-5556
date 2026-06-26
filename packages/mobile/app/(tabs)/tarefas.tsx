import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Alert } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { COLORS } from "../../lib/theme";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";

const TIPO: Record<string, { label: string; emoji: string; rota?: string }> = {
  separacao: { label: "Separação", emoji: "📦", rota: "/(tabs)/operacoes?abrir=separacao" },
  checkout: { label: "Recebimento", emoji: "📥", rota: "/(tabs)/operacoes?abrir=checkout" },
  inventario: { label: "Inventário", emoji: "🧮", rota: "/(tabs)/operacoes?abrir=inventario" },
  ajuste: { label: "Ajuste", emoji: "⚖️", rota: "/(tabs)/operacoes?abrir=ajuste" },
  movimentacao: { label: "Movimentação", emoji: "🔄", rota: "/(tabs)/operacoes?abrir=movimentacao" },
  etiqueta: { label: "Etiquetas", emoji: "🏷️", rota: "/(tabs)/operacoes?abrir=etiquetas" },
  consulta: { label: "Consulta", emoji: "🔍", rota: "/(tabs)/consulta" },
};

const STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente", em_execucao: "Em andamento", aguardando_aprovacao: "Aguardando aprovação",
};

export default function Tarefas() {
  const dep = useDepositante();
  const user = useUser();
  const qc = useQueryClient();

  const q = useQuery({
    queryKey: ["tarefas-minhas", dep?.id],
    queryFn: () => apiClient.get("/tarefas-coletor/minhas", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const iniciar = useMutation({
    mutationFn: (id: number) => apiClient.post(`/tarefas-coletor/${id}/iniciar`, { operadorId: user?.id, operadorNome: user?.name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tarefas-minhas"] }),
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  const tarefas: any[] = q.data?.tarefas ?? [];

  const abrir = (t: any) => {
    if (t.status === "pendente") iniciar.mutate(t.id);
    const rota = TIPO[t.tipo]?.rota;
    if (rota) router.push(rota as any);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={q.isFetching} onRefresh={q.refetch} tintColor={COLORS.orange} />}>

      {q.isLoading ? (
        <ActivityIndicator color={COLORS.orange} style={{ marginTop: 40 }} />
      ) : tarefas.length === 0 ? (
        <View style={styles.empty}>
          <Text style={{ fontSize: 40 }}>✅</Text>
          <Text style={styles.emptyText}>Nenhuma tarefa atribuída a você</Text>
          <Text style={styles.emptySub}>As tarefas enviadas pelo Gestor aparecem aqui.</Text>
        </View>
      ) : (
        tarefas.map((t) => {
          const info = TIPO[t.tipo] ?? { label: t.tipo, emoji: "•" };
          const prioCor = t.prioridade >= 2 ? COLORS.red : t.prioridade === 1 ? COLORS.amber : COLORS.green;
          return (
            <TouchableOpacity key={t.id} style={styles.card} onPress={() => abrir(t)}>
              <View style={[styles.iconBox, { backgroundColor: COLORS.cream }]}>
                <Text style={{ fontSize: 22 }}>{info.emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{t.titulo ?? info.label}</Text>
                <Text style={styles.sub}>{info.label} · #{t.id}{t.descricao ? ` · ${t.descricao}` : ""}</Text>
                <View style={styles.badgeRow}>
                  <View style={[styles.prioBadge, { backgroundColor: prioCor + "22" }]}>
                    <View style={[styles.prioDot, { backgroundColor: prioCor }]} />
                    <Text style={[styles.prioText, { color: prioCor }]}>
                      {t.prioridade >= 2 ? "Urgente" : t.prioridade === 1 ? "Alta" : "Normal"}
                    </Text>
                  </View>
                  <Text style={styles.statusText}>{STATUS_LABEL[t.status] ?? t.status}</Text>
                </View>
              </View>
              <Text style={styles.arrow}>›</Text>
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  empty: { backgroundColor: "#fff", borderRadius: 16, padding: 32, alignItems: "center", marginTop: 30, borderWidth: 1, borderColor: COLORS.border, gap: 8 },
  emptyText: { color: COLORS.text, fontSize: 16, fontWeight: "700" },
  emptySub: { color: COLORS.textMuted, fontSize: 13, textAlign: "center" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  iconBox: { width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  sub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
  prioBadge: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  prioDot: { width: 7, height: 7, borderRadius: 4 },
  prioText: { fontSize: 11, fontWeight: "700" },
  statusText: { fontSize: 11, color: COLORS.textMuted, fontWeight: "600" },
  arrow: { fontSize: 26, color: COLORS.orange, fontWeight: "300" },
});
