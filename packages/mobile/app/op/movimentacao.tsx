import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";

export default function Movimentacao() {
  const dep = useDepositante();
  const user = useUser();
  const [produto, setProduto] = useState<any>(null);
  const [origemId, setOrigemId] = useState<number | null>(null);
  const [destinoId, setDestinoId] = useState<number | null>(null);
  const [qtd, setQtd] = useState("1");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [step, setStep] = useState<"produto" | "posicoes">("produto");

  const posQ = useQuery({
    queryKey: ["posicoes"],
    queryFn: () => apiClient.get("/posicoes"),
    enabled: step === "posicoes",
  });
  const posicoes: any[] = posQ.data?.posicoes ?? [];

  const buscarProduto = async (code: string) => {
    try {
      const data = await apiClient.get("/produtos/consulta", { q: code, depositanteId: dep?.id });
      if (!data?.produto) { Alert.alert("Não encontrado", `Nenhum produto para "${code}".`); return; }
      setProduto(data.produto);
      setStep("posicoes");
    } catch (e: any) { Alert.alert("Erro", e.message); }
  };

  const posLabel = (id: number | null) => {
    const p = posicoes.find((x) => x.id === id);
    return p ? (p.endereco ?? p.codigo ?? `#${p.id}`) : "—";
  };

  const enviar = async () => {
    if (!produto || !origemId || !destinoId) { Alert.alert("Atenção", "Selecione origem e destino."); return; }
    if (origemId === destinoId) { Alert.alert("Atenção", "Origem e destino devem ser diferentes."); return; }
    const q = Number(qtd);
    if (!q || q <= 0) { Alert.alert("Atenção", "Quantidade inválida."); return; }
    setEnviando(true);
    try {
      await apiClient.post("/aprovacoes-coletor", {
        depositanteId: dep?.id,
        tipo: "movimentacao_posicao",
        produtoId: produto.id,
        produtoCodigo: produto.codigo,
        produtoDescricao: produto.descricao,
        posicaoOrigemId: origemId,
        posicaoOrigem: posLabel(origemId),
        posicaoDestinoId: destinoId,
        posicaoDestino: posLabel(destinoId),
        quantidadeMovimentada: q,
        motivo,
        solicitanteId: user?.id,
        solicitanteNome: user?.name,
      });
      Alert.alert(
        "✅ Enviado para aprovação",
        "A movimentação foi registrada e aguarda aprovação do supervisor/administrador.",
        [{ text: "OK", onPress: () => { setProduto(null); setOrigemId(null); setDestinoId(null); setQtd("1"); setMotivo(""); setStep("produto"); } }]
      );
    } catch (e: any) { Alert.alert("Erro", e.message); }
    finally { setEnviando(false); }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.warnBox}>
        <Text style={styles.warnText}>🔒 Movimentações ficam pendentes de aprovação do supervisor/administrador.</Text>
      </View>

      {step === "produto" ? (
        <View style={styles.card}>
          <Text style={styles.scanLabel}>Bipe o produto a movimentar</Text>
          <ScannerBox onScan={buscarProduto} manualPlaceholder="Código / EAN do produto" />
        </View>
      ) : (
        <>
          <View style={styles.prodCard}>
            <Text style={styles.prodNome}>{produto?.descricao}</Text>
            <Text style={styles.prodCod}>{produto?.codigo}</Text>
          </View>

          <PosPicker title="📤 Posição de origem" posicoes={posicoes} loading={posQ.isLoading}
            selected={origemId} onSelect={setOrigemId} />
          <PosPicker title="📥 Posição de destino" posicoes={posicoes} loading={posQ.isLoading}
            selected={destinoId} onSelect={setDestinoId} />

          <View style={styles.card}>
            <Text style={styles.fieldLabel}>Quantidade</Text>
            <View style={styles.qtdRow}>
              <TouchableOpacity style={styles.qtdBtn} onPress={() => setQtd((v) => String(Math.max(1, Number(v) - 1)))}><Text style={styles.qtdBtnText}>−</Text></TouchableOpacity>
              <TextInput style={styles.qtdInput} value={qtd} onChangeText={setQtd} keyboardType="numeric" textAlign="center" />
              <TouchableOpacity style={styles.qtdBtn} onPress={() => setQtd((v) => String(Number(v) + 1))}><Text style={styles.qtdBtnText}>+</Text></TouchableOpacity>
            </View>
            <Text style={styles.fieldLabel}>Motivo (opcional)</Text>
            <TextInput style={styles.motivoInput} value={motivo} onChangeText={setMotivo}
              placeholder="Ex: reorganização, otimização de espaço..." placeholderTextColor="#9ca3af" />

            <View style={styles.actions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => { setStep("produto"); setProduto(null); }}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.sendBtn, enviando && { opacity: 0.6 }]} onPress={enviar} disabled={enviando}>
                {enviando ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Enviar p/ aprovação</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}
    </ScrollView>
  );
}

function PosPicker({ title, posicoes, loading, selected, onSelect }: any) {
  return (
    <View style={styles.card}>
      <Text style={styles.fieldLabel}>{title}</Text>
      {loading ? <ActivityIndicator color={COLORS.orange} /> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
          {posicoes.map((p: any) => (
            <TouchableOpacity key={p.id} onPress={() => onSelect(p.id)}
              style={[styles.posChip, selected === p.id && { backgroundColor: COLORS.orange, borderColor: COLORS.orange }]}>
              <Text style={[styles.posChipText, selected === p.id && { color: "#fff" }]}>{p.endereco ?? p.codigo ?? `#${p.id}`}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  warnBox: { backgroundColor: "#FEF3C7", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#FCD34D" },
  warnText: { color: "#92400E", fontWeight: "600", fontSize: 12 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  prodCard: { backgroundColor: COLORS.brown, borderRadius: 14, padding: 16 },
  prodNome: { color: "#fff", fontSize: 16, fontWeight: "800" },
  prodCod: { color: "#E7D8C5", fontSize: 12, marginTop: 2, fontFamily: "monospace" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.text, marginBottom: 8 },
  posChip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: "#FAF7F2" },
  posChipText: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  qtdRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  qtdBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: COLORS.cream, alignItems: "center", justifyContent: "center" },
  qtdBtnText: { fontSize: 24, fontWeight: "800", color: COLORS.brown },
  qtdInput: { flex: 1, backgroundColor: "#FAF7F2", borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 11, fontSize: 22, fontWeight: "900", color: COLORS.text },
  motivoInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: COLORS.text, backgroundColor: "#FAF7F2", marginTop: 4 },
  actions: { flexDirection: "row", gap: 12, marginTop: 18 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  cancelText: { color: COLORS.textMuted, fontWeight: "700" },
  sendBtn: { flex: 2, backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
