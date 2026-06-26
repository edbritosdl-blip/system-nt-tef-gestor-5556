import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, RefreshControl } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";

export default function Inventario() {
  const dep = useDepositante();
  const user = useUser();
  const qc = useQueryClient();
  const [sel, setSel] = useState<number | null>(null);
  const [foco, setFoco] = useState<any>(null); // item sendo contado
  const [contagem, setContagem] = useState("");

  const listQ = useQuery({
    queryKey: ["inventarios", dep?.id],
    queryFn: () => apiClient.get("/inventarios", { depositanteId: dep?.id }),
    enabled: !!dep?.id,
  });

  const detQ = useQuery({
    queryKey: ["inventario", sel],
    queryFn: () => apiClient.get(`/inventarios/${sel}`),
    enabled: !!sel,
  });

  const contar = useMutation({
    mutationFn: (p: { itemId: number; quantidadeContada: number }) =>
      apiClient.post(`/inventarios/${sel}/contar`, { ...p, userId: user?.id }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["inventario", sel] }); setFoco(null); setContagem(""); },
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  const invs: any[] = (listQ.data?.inventarios ?? []).filter((i: any) => i.status !== "encerrado");

  if (!sel) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={listQ.isFetching} onRefresh={listQ.refetch} tintColor={COLORS.orange} />}>
        <Text style={styles.h}>Inventários em aberto</Text>
        {listQ.isLoading ? <ActivityIndicator color={COLORS.orange} style={{ marginTop: 30 }} /> :
          invs.length === 0 ? <View style={styles.empty}><Text style={styles.emptyText}>Nenhum inventário em aberto.{"\n"}Crie pelo Gestor.</Text></View> :
            invs.map((i) => (
              <TouchableOpacity key={i.id} style={styles.card} onPress={() => setSel(i.id)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{i.nome ?? `Inventário #${i.id}`}</Text>
                  <Text style={styles.cardSub}>{i.tipo ?? "cíclico"} · {i.status}</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
            ))}
      </ScrollView>
    );
  }

  const itens: any[] = detQ.data?.itens ?? [];
  const contados = itens.filter((i) => i.quantidadeContada !== null).length;

  const bipar = (code: string) => {
    const item = itens.find((i) => i.codigo === code || i.ean === code || String(i.produtoId) === code || i.descricao?.toLowerCase().includes(code.toLowerCase()));
    if (!item) { Alert.alert("Não encontrado", `"${code}" não está neste inventário.`); return; }
    setFoco(item);
    setContagem(item.quantidadeContada != null ? String(item.quantidadeContada) : "");
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={() => { setSel(null); setFoco(null); }}><Text style={styles.back}>‹ Voltar à lista</Text></TouchableOpacity>

      <View style={styles.headerCard}>
        <Text style={styles.headerTitle}>{detQ.data?.inventario?.nome ?? `Inventário #${sel}`}</Text>
        <Text style={styles.headerSub}>{contados} de {itens.length} itens contados</Text>
      </View>

      {foco ? (
        <View style={styles.focoCard}>
          <Text style={styles.focoNome}>{foco.descricao ?? foco.codigo}</Text>
          <Text style={styles.focoCod}>{foco.codigo}</Text>
          <Text style={styles.focoSys}>Sistema: {foco.quantidadeSistema ?? 0}</Text>
          <Text style={styles.fieldLabel}>Quantidade contada</Text>
          <TextInput style={styles.contInput} value={contagem} onChangeText={setContagem} keyboardType="numeric" autoFocus textAlign="center" />
          <View style={styles.actions}>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setFoco(null)}><Text style={styles.cancelText}>Cancelar</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.confirmBtn, contar.isPending && { opacity: 0.6 }]}
              onPress={() => { const q = Number(contagem); if (isNaN(q)) { Alert.alert("Atenção", "Informe a quantidade."); return; } contar.mutate({ itemId: foco.id, quantidadeContada: q }); }}
              disabled={contar.isPending}>
              {contar.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmText}>Confirmar contagem</Text>}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.scanCard}>
          <Text style={styles.scanLabel}>Bipe o produto para contar</Text>
          <ScannerBox onScan={bipar} manualPlaceholder="Código / EAN do produto" />
        </View>
      )}

      {itens.map((i) => {
        const counted = i.quantidadeContada !== null;
        const diff = counted ? (i.quantidadeContada ?? 0) - (i.quantidadeSistema ?? 0) : 0;
        return (
          <TouchableOpacity key={i.id} style={[styles.itemCard, counted && { borderColor: diff === 0 ? COLORS.green : COLORS.amber }]}
            onPress={() => { setFoco(i); setContagem(counted ? String(i.quantidadeContada) : ""); }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemNome}>{i.descricao ?? i.codigo}</Text>
              <Text style={styles.itemCod}>Sistema: {i.quantidadeSistema ?? 0}</Text>
            </View>
            {counted ? (
              <View style={{ alignItems: "flex-end" }}>
                <Text style={styles.itemCount}>{i.quantidadeContada}</Text>
                {diff !== 0 && <Text style={[styles.itemDiff, { color: diff > 0 ? COLORS.green : COLORS.red }]}>{diff > 0 ? "+" : ""}{diff}</Text>}
              </View>
            ) : <Text style={styles.pendente}>contar ›</Text>}
          </TouchableOpacity>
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
  emptyText: { color: COLORS.textMuted, textAlign: "center" },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  cardTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  cardSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  arrow: { fontSize: 26, color: COLORS.orange, fontWeight: "300" },
  headerCard: { backgroundColor: COLORS.brown, borderRadius: 14, padding: 16 },
  headerTitle: { color: "#fff", fontSize: 16, fontWeight: "800" },
  headerSub: { color: "#E7D8C5", fontSize: 13, marginTop: 3 },
  scanCard: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  focoCard: { backgroundColor: "#fff", borderRadius: 14, padding: 18, borderWidth: 2, borderColor: COLORS.orange },
  focoNome: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  focoCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, fontFamily: "monospace" },
  focoSys: { fontSize: 13, color: COLORS.textMuted, marginTop: 8 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.text, marginBottom: 6, marginTop: 12 },
  contInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 14, fontSize: 26, fontWeight: "900", color: COLORS.text, backgroundColor: "#FAF7F2" },
  actions: { flexDirection: "row", gap: 12, marginTop: 16 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  cancelText: { color: COLORS.textMuted, fontWeight: "700" },
  confirmBtn: { flex: 2, backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  confirmText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  itemCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  itemNome: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  itemCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  itemCount: { fontSize: 17, fontWeight: "900", color: COLORS.text },
  itemDiff: { fontSize: 12, fontWeight: "800" },
  pendente: { fontSize: 13, color: COLORS.orange, fontWeight: "700" },
});
