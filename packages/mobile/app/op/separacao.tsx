import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante } from "../../lib/hooks";

export default function Separacao() {
  const dep = useDepositante();
  const qc = useQueryClient();
  const [sel, setSel] = useState<number | null>(null);

  const listQ = useQuery({
    queryKey: ["separacoes", dep?.id],
    queryFn: () => apiClient.get("/separacoes", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const detQ = useQuery({
    queryKey: ["separacao", sel],
    queryFn: () => apiClient.get(`/separacoes/${sel}`),
    enabled: !!sel,
  });

  const bipar = useMutation({
    mutationFn: (codigo: string) => apiClient.post(`/separacoes/${sel}/bipar`, { codigo, quantidade: 1 }),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["separacao", sel] });
      if (data?.todosConcluidos) Alert.alert("✅ Separação concluída!", "Todos os itens foram bipados.");
    },
    onError: (e: any) => Alert.alert("⚠️ Não encontrado", e.message),
  });

  const seps: any[] = (listQ.data?.separacoes ?? []).filter((s: any) => s.status !== "concluida" && s.status !== "cancelada");

  if (!sel) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={listQ.isFetching} onRefresh={listQ.refetch} tintColor={COLORS.orange} />}>
        <Text style={styles.h}>Separações em aberto</Text>
        {listQ.isLoading ? <ActivityIndicator color={COLORS.orange} style={{ marginTop: 30 }} /> :
          seps.length === 0 ? <View style={styles.empty}><Text style={styles.emptyText}>Nenhuma separação em aberto</Text></View> :
            seps.map((s) => (
              <TouchableOpacity key={s.id} style={styles.card} onPress={() => setSel(s.id)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Separação #{s.id}</Text>
                  <Text style={styles.cardSub}>{s.cliente ?? s.referencia ?? "—"} · {s.status}</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
            ))}
      </ScrollView>
    );
  }

  const sep = detQ.data?.separacao;
  const itens: any[] = detQ.data?.itens ?? [];
  const totalOk = itens.filter((i) => i.status === "ok" || i.status === "excesso").length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={() => setSel(null)}><Text style={styles.back}>‹ Voltar à lista</Text></TouchableOpacity>

      <View style={styles.headerCard}>
        <Text style={styles.headerTitle}>Separação #{sep?.id}</Text>
        <Text style={styles.headerSub}>{totalOk} de {itens.length} itens concluídos</Text>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: `${itens.length ? (totalOk / itens.length) * 100 : 0}%` }]} />
        </View>
      </View>

      <View style={styles.scanCard}>
        <Text style={styles.scanLabel}>Bipe o item separado</Text>
        <ScannerBox onScan={(c) => bipar.mutate(c)} hint="Bipe o produto" manualPlaceholder="Código / EAN do item" />
        {bipar.isPending && <ActivityIndicator color={COLORS.orange} style={{ marginTop: 8 }} />}
      </View>

      {itens.map((i) => {
        const done = i.status === "ok" || i.status === "excesso";
        return (
          <View key={i.id} style={[styles.itemCard, done && { borderColor: COLORS.green, backgroundColor: "#F0FDF4" }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemNome}>{i.descricao ?? i.codigo}</Text>
              <Text style={styles.itemCod}>{i.codigo}</Text>
            </View>
            <View style={styles.itemQtd}>
              <Text style={[styles.itemQtdNum, done && { color: COLORS.green }]}>
                {i.quantidadeSeparada ?? 0}/{i.quantidadeSolicitada ?? 0}
              </Text>
              {done && <Text style={styles.itemCheck}>✓</Text>}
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
  h: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  back: { color: COLORS.orange, fontWeight: "700", fontSize: 14 },
  empty: { backgroundColor: "#fff", borderRadius: 14, padding: 28, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  cardTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  cardSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  arrow: { fontSize: 26, color: COLORS.orange, fontWeight: "300" },
  headerCard: { backgroundColor: COLORS.brown, borderRadius: 14, padding: 16 },
  headerTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  headerSub: { color: "#E7D8C5", fontSize: 13, marginTop: 3 },
  progressBar: { height: 8, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 4, marginTop: 10, overflow: "hidden" },
  progressFill: { height: 8, backgroundColor: COLORS.orange, borderRadius: 4 },
  scanCard: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  itemCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  itemNome: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  itemCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, fontFamily: "monospace" },
  itemQtd: { flexDirection: "row", alignItems: "center", gap: 6 },
  itemQtdNum: { fontSize: 16, fontWeight: "900", color: COLORS.text },
  itemCheck: { fontSize: 18, color: COLORS.green, fontWeight: "900" },
});
