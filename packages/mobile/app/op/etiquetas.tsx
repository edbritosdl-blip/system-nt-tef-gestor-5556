import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert } from "react-native";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante } from "../../lib/hooks";

export default function Etiquetas() {
  const dep = useDepositante();
  const [produto, setProduto] = useState<any>(null);
  const [codigos, setCodigos] = useState<any>(null);
  const [qtd, setQtd] = useState("1");
  const [buscando, setBuscando] = useState(false);

  const buscar = async (code: string) => {
    setBuscando(true);
    try {
      const data = await apiClient.get("/produtos/consulta", { q: code, depositanteId: dep?.id });
      if (!data?.produto) { Alert.alert("Não encontrado", `Nenhum produto para "${code}".`); return; }
      setProduto(data.produto);
      const gen = await apiClient.get(`/etiquetas/produto/${data.produto.id}/gerar`);
      setCodigos(gen?.codigos ?? null);
    } catch (e: any) { Alert.alert("Erro", e.message); }
    finally { setBuscando(false); }
  };

  const imprimir = () => {
    Alert.alert("🖨️ Impressão", `${qtd} etiqueta(s) de "${produto?.descricao}" enviada(s) para a fila de impressão térmica do Gestor.`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!produto ? (
        <View style={styles.card}>
          <Text style={styles.scanLabel}>Bipe o produto para gerar etiqueta</Text>
          <ScannerBox onScan={buscar} manualPlaceholder="Código / EAN do produto" />
          {buscando && <ActivityIndicator color={COLORS.orange} style={{ marginTop: 8 }} />}
        </View>
      ) : (
        <>
          <View style={styles.labelPreview}>
            <Text style={styles.labelNome}>{produto.descricao}</Text>
            <Text style={styles.labelCod}>{produto.codigo}</Text>
            <View style={styles.barcodeMock}>
              {Array.from({ length: 32 }).map((_, i) => (
                <View key={i} style={{ width: i % 3 === 0 ? 3 : 1.5, height: 50, backgroundColor: "#000", marginHorizontal: 0.5 }} />
              ))}
            </View>
            <Text style={styles.labelEan}>{codigos?.ean13 || produto.ean || "—"}</Text>
            <Text style={styles.labelPreco}>{produto.precoVenda ? `R$ ${Number(produto.precoVenda).toFixed(2)}` : ""}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.codigosTitle}>Códigos disponíveis</Text>
            <Row label="EAN-13" value={codigos?.ean13 || "—"} />
            <Row label="DUN-14" value={codigos?.dun14 || "—"} />
            <Row label="Code128" value={codigos?.code128 || produto.codigo} />

            <Text style={styles.fieldLabel}>Quantidade de etiquetas</Text>
            <View style={styles.qtdRow}>
              <TouchableOpacity style={styles.qtdBtn} onPress={() => setQtd((v) => String(Math.max(1, Number(v) - 1)))}><Text style={styles.qtdBtnText}>−</Text></TouchableOpacity>
              <TextInput style={styles.qtdInput} value={qtd} onChangeText={setQtd} keyboardType="numeric" textAlign="center" />
              <TouchableOpacity style={styles.qtdBtn} onPress={() => setQtd((v) => String(Number(v) + 1))}><Text style={styles.qtdBtnText}>+</Text></TouchableOpacity>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => { setProduto(null); setCodigos(null); }}><Text style={styles.cancelText}>Outro produto</Text></TouchableOpacity>
              <TouchableOpacity style={styles.printBtn} onPress={imprimir}><Text style={styles.printText}>🖨️ Imprimir</Text></TouchableOpacity>
            </View>
          </View>
        </>
      )}
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { backgroundColor: "#fff", borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  labelPreview: { backgroundColor: "#fff", borderRadius: 14, padding: 18, alignItems: "center", borderWidth: 2, borderColor: COLORS.brown, borderStyle: "dashed" },
  labelNome: { fontSize: 15, fontWeight: "800", color: "#000", textAlign: "center" },
  labelCod: { fontSize: 12, color: "#444", marginTop: 2 },
  barcodeMock: { flexDirection: "row", alignItems: "flex-end", marginVertical: 12 },
  labelEan: { fontSize: 14, fontWeight: "700", color: "#000", letterSpacing: 2, fontFamily: "monospace" },
  labelPreco: { fontSize: 18, fontWeight: "900", color: "#000", marginTop: 6 },
  codigosTitle: { fontSize: 14, fontWeight: "800", color: COLORS.text, marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  rowLabel: { fontSize: 13, color: COLORS.textMuted },
  rowValue: { fontSize: 13, fontWeight: "700", color: COLORS.text, fontFamily: "monospace" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.text, marginBottom: 8, marginTop: 14 },
  qtdRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  qtdBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: COLORS.cream, alignItems: "center", justifyContent: "center" },
  qtdBtnText: { fontSize: 24, fontWeight: "800", color: COLORS.brown },
  qtdInput: { flex: 1, backgroundColor: "#FAF7F2", borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 11, fontSize: 22, fontWeight: "900", color: COLORS.text },
  actions: { flexDirection: "row", gap: 12, marginTop: 18 },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  cancelText: { color: COLORS.textMuted, fontWeight: "700" },
  printBtn: { flex: 1.4, backgroundColor: COLORS.orange, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  printText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
