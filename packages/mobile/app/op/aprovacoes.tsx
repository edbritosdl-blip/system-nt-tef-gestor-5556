import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { COLORS } from "../../lib/theme";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser, isSupervisor } from "../../lib/hooks";

export default function Aprovacoes() {
  const dep = useDepositante();
  const user = useUser();
  const qc = useQueryClient();
  const supervisor = isSupervisor(user?.role);

  const q = useQuery({
    queryKey: ["aprovacoes", dep?.id],
    queryFn: () => apiClient.get("/aprovacoes-coletor", { depositanteId: dep?.id, status: "pendente" }),
    enabled: !!dep?.id && supervisor,
  });

  const aprovar = useMutation({
    mutationFn: (id: number) => apiClient.post(`/aprovacoes-coletor/${id}/aprovar`, { aprovadorId: user?.id, aprovadorNome: user?.name }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["aprovacoes"] }); qc.invalidateQueries({ queryKey: ["aprov-count"] }); },
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  const rejeitar = useMutation({
    mutationFn: (id: number) => apiClient.post(`/aprovacoes-coletor/${id}/rejeitar`, { aprovadorId: user?.id, aprovadorNome: user?.name, motivoRejeicao: "Rejeitado pelo supervisor" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["aprovacoes"] }); qc.invalidateQueries({ queryKey: ["aprov-count"] }); },
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  if (!supervisor) {
    return <View style={styles.center}><Text style={styles.noAccess}>🔒 Apenas supervisores/administradores podem aprovar.</Text></View>;
  }

  const lista: any[] = q.data?.aprovacoes ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={q.isFetching} onRefresh={q.refetch} tintColor={COLORS.orange} />}>
      {q.isLoading ? <ActivityIndicator color={COLORS.orange} style={{ marginTop: 30 }} /> :
        lista.length === 0 ? (
          <View style={styles.empty}><Text style={{ fontSize: 40 }}>✅</Text><Text style={styles.emptyText}>Nenhuma aprovação pendente</Text></View>
        ) : lista.map((a) => {
          const isAjuste = a.tipo === "ajuste_estoque";
          return (
            <View key={a.id} style={styles.card}>
              <View style={styles.cardHead}>
                <View style={[styles.tipoBadge, { backgroundColor: isAjuste ? "#DBEAFE" : "#FCE7F3" }]}>
                  <Text style={[styles.tipoText, { color: isAjuste ? "#1D4ED8" : "#BE185D" }]}>
                    {isAjuste ? "⚖️ Ajuste" : "🔄 Movimentação"}
                  </Text>
                </View>
                <Text style={styles.solicitante}>por {a.solicitanteNome ?? "operador"}</Text>
              </View>

              <Text style={styles.prodNome}>{a.produtoDescricao ?? a.produtoCodigo}</Text>
              <Text style={styles.prodCod}>{a.produtoCodigo}</Text>

              {isAjuste ? (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>De {a.quantidadeAnterior ?? 0} → </Text>
                  <Text style={[styles.detailValue, { color: (a.quantidadeNova ?? 0) > (a.quantidadeAnterior ?? 0) ? COLORS.green : COLORS.red }]}>
                    {a.quantidadeNova ?? 0}
                  </Text>
                </View>
              ) : (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{a.posicaoOrigem ?? "?"} → {a.posicaoDestino ?? "?"}</Text>
                  <Text style={styles.detailValue}> · {a.quantidadeMovimentada ?? 0} un</Text>
                </View>
              )}

              {a.motivo ? <Text style={styles.motivo}>Motivo: {a.motivo}</Text> : null}

              <View style={styles.actions}>
                <TouchableOpacity style={styles.rejBtn} onPress={() =>
                  Alert.alert("Rejeitar?", "Confirmar rejeição desta solicitação?", [
                    { text: "Cancelar", style: "cancel" },
                    { text: "Rejeitar", style: "destructive", onPress: () => rejeitar.mutate(a.id) },
                  ])
                } disabled={rejeitar.isPending}>
                  <Text style={styles.rejText}>Rejeitar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.aprBtn} onPress={() => aprovar.mutate(a.id)} disabled={aprovar.isPending}>
                  {aprovar.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.aprText}>Aprovar</Text>}
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, backgroundColor: COLORS.bg },
  noAccess: { color: COLORS.textMuted, fontSize: 15, textAlign: "center" },
  empty: { backgroundColor: "#fff", borderRadius: 16, padding: 32, alignItems: "center", marginTop: 30, borderWidth: 1, borderColor: COLORS.border, gap: 8 },
  emptyText: { color: COLORS.text, fontSize: 15, fontWeight: "700" },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  tipoBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  tipoText: { fontSize: 12, fontWeight: "800" },
  solicitante: { fontSize: 12, color: COLORS.textMuted },
  prodNome: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  prodCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, fontFamily: "monospace" },
  detailRow: { flexDirection: "row", alignItems: "center", marginTop: 10 },
  detailLabel: { fontSize: 14, color: COLORS.text, fontWeight: "600" },
  detailValue: { fontSize: 16, fontWeight: "900", color: COLORS.text },
  motivo: { fontSize: 13, color: COLORS.textMuted, marginTop: 8, fontStyle: "italic" },
  actions: { flexDirection: "row", gap: 12, marginTop: 16 },
  rejBtn: { flex: 1, borderWidth: 1.5, borderColor: COLORS.red, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  rejText: { color: COLORS.red, fontWeight: "800" },
  aprBtn: { flex: 2, backgroundColor: COLORS.green, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  aprText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
