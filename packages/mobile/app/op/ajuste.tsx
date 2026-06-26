import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert } from "react-native";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser } from "../../lib/hooks";

export default function Ajuste() {
  const dep = useDepositante();
  const user = useUser();
  const [produto, setProduto] = useState<any>(null);
  const [buscando, setBuscando] = useState(false);
  const [novaQtd, setNovaQtd] = useState("");
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);

  const buscar = async (code: string) => {
    setBuscando(true);
    try {
      const data = await apiClient.get("/produtos/consulta", { q: code, depositanteId: dep?.id });
      if (!data?.produto) { Alert.alert("Não encontrado", `Nenhum produto para "${code}".`); return; }
      setProduto(data.produto);
      setNovaQtd(String(data.produto.estoqueAtual ?? 0));
    } catch (e: any) {
      Alert.alert("Erro", e.message);
    } finally {
      setBuscando(false);
    }
  };

  const enviar = async () => {
    if (!produto) return;
    const nova = Number(novaQtd);
    const anterior = produto.estoqueAtual ?? 0;
    if (isNaN(nova)) { Alert.alert("Atenção", "Informe a quantidade nova."); return; }
    if (nova === anterior) { Alert.alert("Atenção", "A quantidade nova é igual à atual."); return; }
    setEnviando(true);
    try {
      await apiClient.post("/aprovacoes-coletor", {
        depositanteId: dep?.id,
        tipo: "ajuste_estoque",
        produtoId: produto.id,
        produtoCodigo: produto.codigo,
        produtoDescricao: produto.descricao,
        quantidadeAnterior: anterior,
        quantidadeNova: nova,
        ajusteTipo: nova > anterior ? "positivo" : "negativo",
        motivo,
        solicitanteId: user?.id,
        solicitanteNome: user?.name,
      });
      Alert.alert(
        "✅ Enviado para aprovação",
        "O ajuste foi registrado e aguarda aprovação do supervisor/administrador no Gestor.",
        [{ text: "OK", onPress: () => { setProduto(null); setNovaQtd(""); setMotivo(""); } }]
      );
    } catch (e: any) {
      Alert.alert("Erro", e.message);
    } finally {
      setEnviando(false);
    }
  };

  const diff = produto ? Number(novaQtd || 0) - (produto.estoqueAtual ?? 0) : 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.warnBox}>
        <Text style={styles.warnText}>🔒 Ajustes ficam pendentes de aprovação do supervisor/administrador.</Text>
      </View>

      {!produto ? (
        <View style={styles.card}>
          <Text style={styles.scanLabel}>Bipe o produto a ajustar</Text>
          <ScannerBox onScan={buscar} manualPlaceholder="Código / EAN do produto" />
          {buscando && <ActivityIndicator color={COLORS.orange} style={{ marginTop: 8 }} />}
        </View>
      ) : (
        <>
          <View style={styles.prodCard}>
            <Text style={styles.prodNome}>{produto.descricao}</Text>
            <Text style={styles.prodCod}>{produto.codigo}</Text>
            <View style={styles.atualRow}>
              <Text style={styles.atualLabel}>Estoque atual</Text>
              <Text style={styles.atualNum}>{produto.estoqueAtual ?? 0} {produto.unidade ?? "UN"}</Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.fieldLabel}>Nova quantidade</Text>
            <TextInput style={styles.qtdInput} value={novaQtd} onChangeText={setNovaQtd} keyboardType="numeric" />
            {diff !== 0 && (
              <Text style={[styles.diffText, { color: diff > 0 ? COLORS.green : COLORS.red }]}>
                {diff > 0 ? "▲ +" : "▼ "}{diff} {produto.unidade ?? "UN"}
              </Text>
            )}
            <Text style={styles.fieldLabel}>Motivo</Text>
            <TextInput style={styles.motivoInput} value={motivo} onChangeText={setMotivo}
              placeholder="Ex: quebra, avaria, contagem física..." placeholderTextColor="#9ca3af" multiline />

            <View style={styles.actions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setProduto(null)}>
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
  atualRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  atualLabel: { color: "#C9B6A0", fontSize: 13 },
  atualNum: { color: COLORS.orange, fontSize: 18, fontWeight: "900" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.text, marginBottom: 6, marginTop: 10 },
  qtdInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, fontSize: 22, fontWeight: "900", color: COLORS.text, backgroundColor: "#FAF7F2", textAlign: "center" },
  diffText: { fontSize: 15, fontWeight: "800", marginTop: 8, textAlign: "center" },
  motivoInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, color: COLORS.text, backgroundColor: "#FAF7F2", minHeight: 60, textAlignVertical: "top" },
  actions: { flexDirection: "row", gap: 12, marginTop: 18 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  cancelText: { color: COLORS.textMuted, fontWeight: "700" },
  sendBtn: { flex: 2, backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
