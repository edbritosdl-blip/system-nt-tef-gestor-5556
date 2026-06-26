import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";

export default function Checkout() {
  const dep = useDepositante();
  const user = useUser();
  const qc = useQueryClient();
  const [checkout, setCheckout] = useState<any>(null);
  const [itens, setItens] = useState<any[]>([]);
  const [iniciando, setIniciando] = useState(false);

  const nfesQ = useQuery({
    queryKey: ["nfes", dep?.id],
    queryFn: () => apiClient.get("/nfes", { depositanteId: dep?.id }),
    enabled: !!dep?.id && !checkout,
  });

  const nfes: any[] = (nfesQ.data?.nfes ?? []).filter((n: any) => (n.direcaoCfop ?? "entrada") === "entrada");

  const iniciar = async (nfe: any) => {
    setIniciando(true);
    try {
      const data = await apiClient.post("/checkout-recebimento/iniciar", { nfeId: nfe.id, depositanteId: dep?.id, userId: user?.id });
      setCheckout(data.checkout);
      setItens(data.itens ?? []);
    } catch (e: any) { Alert.alert("Erro", e.message); }
    finally { setIniciando(false); }
  };

  const bipar = useMutation({
    mutationFn: async (item: any) => apiClient.post(`/checkout-recebimento/${checkout.id}/bipar`, { itemId: item.id, quantidadeRecebida: item.quantidadeNf }),
    onSuccess: (data: any) => {
      setItens((prev) => prev.map((i) => i.id === data.item.id ? data.item : i));
    },
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  const onScan = (code: string) => {
    const item = itens.find((i) => i.codigo === code || i.ean === code);
    if (!item) { Alert.alert("⚠️ Não encontrado", `"${code}" não está nesta NF.`); return; }
    bipar.mutate(item);
  };

  const concluir = useMutation({
    mutationFn: () => apiClient.post(`/checkout-recebimento/${checkout.id}/concluir`, { userId: user?.id }),
    onSuccess: () => { Alert.alert("✅ Recebimento concluído!"); setCheckout(null); setItens([]); qc.invalidateQueries({ queryKey: ["nfes"] }); },
    onError: (e: any) => Alert.alert("Erro", e.message),
  });

  if (!checkout) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={nfesQ.isFetching} onRefresh={nfesQ.refetch} tintColor={COLORS.orange} />}>
        <Text style={styles.h}>Notas para recebimento</Text>
        {iniciando && <ActivityIndicator color={COLORS.orange} style={{ marginTop: 10 }} />}
        {nfesQ.isLoading ? <ActivityIndicator color={COLORS.orange} style={{ marginTop: 30 }} /> :
          nfes.length === 0 ? <View style={styles.empty}><Text style={styles.emptyText}>Nenhuma NF de entrada disponível</Text></View> :
            nfes.map((n) => (
              <TouchableOpacity key={n.id} style={styles.card} onPress={() => iniciar(n)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>NF {n.numero ?? n.id}</Text>
                  <Text style={styles.cardSub}>{n.emitente ?? n.fornecedor ?? "—"}</Text>
                </View>
                <Text style={styles.arrow}>›</Text>
              </TouchableOpacity>
            ))}
      </ScrollView>
    );
  }

  const recebidos = itens.filter((i) => i.status !== "pendente").length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={() => { setCheckout(null); setItens([]); }}><Text style={styles.back}>‹ Voltar</Text></TouchableOpacity>

      <View style={styles.headerCard}>
        <Text style={styles.headerTitle}>Recebimento · NF {checkout.nfeId}</Text>
        <Text style={styles.headerSub}>{recebidos} de {itens.length} itens recebidos</Text>
        <View style={styles.progressBar}><View style={[styles.progressFill, { width: `${itens.length ? (recebidos / itens.length) * 100 : 0}%` }]} /></View>
      </View>

      <View style={styles.scanCard}>
        <Text style={styles.scanLabel}>Bipe o item recebido</Text>
        <ScannerBox onScan={onScan} manualPlaceholder="Código / EAN do item" />
      </View>

      {itens.map((i) => {
        const ok = i.status === "ok";
        const div = i.status === "divergente";
        return (
          <View key={i.id} style={[styles.itemCard, ok && { borderColor: COLORS.green, backgroundColor: "#F0FDF4" }, div && { borderColor: COLORS.amber, backgroundColor: "#FFFBEB" }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemNome}>{i.descricao ?? i.codigo}</Text>
              <Text style={styles.itemCod}>{i.codigo}</Text>
            </View>
            <Text style={[styles.itemQtd, ok && { color: COLORS.green }, div && { color: COLORS.amber }]}>
              {i.quantidadeRecebida ?? 0}/{i.quantidadeNf ?? 0}
            </Text>
          </View>
        );
      })}

      <TouchableOpacity style={[styles.concluirBtn, concluir.isPending && { opacity: 0.6 }]} onPress={() => concluir.mutate()} disabled={concluir.isPending}>
        {concluir.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.concluirText}>Concluir recebimento</Text>}
      </TouchableOpacity>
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
  progressBar: { height: 8, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 4, marginTop: 10, overflow: "hidden" },
  progressFill: { height: 8, backgroundColor: COLORS.orange, borderRadius: 4 },
  scanCard: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  itemCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  itemNome: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  itemCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, fontFamily: "monospace" },
  itemQtd: { fontSize: 16, fontWeight: "900", color: COLORS.text },
  concluirBtn: { backgroundColor: COLORS.green, borderRadius: 14, paddingVertical: 16, alignItems: "center", marginTop: 8 },
  concluirText: { color: "#fff", fontWeight: "800", fontSize: 16 },
});
