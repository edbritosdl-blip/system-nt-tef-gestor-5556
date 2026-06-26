import { useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { COLORS } from "../../lib/theme";
import { ScannerBox } from "../../components/ScannerBox";
import { apiClient } from "../../lib/client";
import { useDepositante } from "../../lib/hooks";

export default function Consulta() {
  const dep = useDepositante();
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<any>(null);
  const [erro, setErro] = useState("");

  const consultar = async (code: string) => {
    setLoading(true);
    setErro("");
    setResultado(null);
    try {
      const data = await apiClient.get("/produtos/consulta", { q: code, depositanteId: dep?.id });
      if (!data?.produto) {
        setErro(`Nenhum produto encontrado para "${code}".`);
      } else {
        setResultado(data);
      }
    } catch (e: any) {
      setErro(e?.message ?? "Erro na consulta.");
    } finally {
      setLoading(false);
    }
  };

  const p = resultado?.produto;
  const posicoes: any[] = resultado?.posicoes ?? [];
  const movs: any[] = resultado?.movimentacoes ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.card}>
        <Text style={styles.scanLabel}>Bipe ou digite o código do produto</Text>
        <ScannerBox onScan={consultar} hint="Aponte para o código do produto" manualPlaceholder="Código, EAN ou DUN" />
      </View>

      {loading && <ActivityIndicator color={COLORS.orange} style={{ marginTop: 20 }} />}

      {erro ? (
        <View style={styles.erroBox}><Text style={styles.erroText}>⚠️ {erro}</Text></View>
      ) : null}

      {p && (
        <>
          <View style={styles.prodCard}>
            <View style={styles.prodHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.prodNome}>{p.descricao}</Text>
                <Text style={styles.prodCod}>Código: {p.codigo}</Text>
              </View>
              <View style={styles.estoqueBox}>
                <Text style={styles.estoqueNum}>{p.estoqueAtual ?? 0}</Text>
                <Text style={styles.estoqueLabel}>{p.unidade ?? "UN"}</Text>
              </View>
            </View>
            <View style={styles.divider} />
            <Row label="EAN" value={p.ean ?? "—"} />
            <Row label="DUN" value={p.dun ?? "—"} />
            <Row label="NCM" value={p.ncm ?? "—"} />
            <Row label="Estoque mínimo" value={String(p.estoqueMinimo ?? "—")} />
            <Row label="Empenhado" value={String(p.estoqueEmpenhado ?? 0)} />
            <Row label="Preço venda" value={p.precoVenda ? `R$ ${Number(p.precoVenda).toFixed(2)}` : "—"} />
            {resultado?.depositante && <Row label="Depositante" value={resultado.depositante.nomeFantasia ?? resultado.depositante.razaoSocial ?? "—"} />}
          </View>

          <Text style={styles.sectionTitle}>📍 Posições ({posicoes.length})</Text>
          {posicoes.length === 0 ? (
            <View style={styles.empty}><Text style={styles.emptyText}>Sem posição cadastrada</Text></View>
          ) : (
            posicoes.map((pos) => (
              <View key={pos.id} style={styles.posCard}>
                <Text style={styles.posCode}>{pos.codigo ?? pos.localizacao ?? `Posição #${pos.id}`}</Text>
                <Text style={styles.posQtd}>{pos.quantidade ?? 0}</Text>
              </View>
            ))
          )}

          {movs.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>🕒 Últimas movimentações</Text>
              {movs.slice(0, 6).map((m) => (
                <View key={m.id} style={styles.movCard}>
                  <Text style={styles.movTipo}>{m.tipo}</Text>
                  <Text style={styles.movQtd}>{m.quantidade}</Text>
                </View>
              ))}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  scanLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text, marginBottom: 12 },
  erroBox: { backgroundColor: "#FEF2F2", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#FECACA" },
  erroText: { color: COLORS.red, fontWeight: "600", fontSize: 13 },
  prodCard: { backgroundColor: "#fff", borderRadius: 16, padding: 18, borderWidth: 1, borderColor: COLORS.border },
  prodHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  prodNome: { fontSize: 17, fontWeight: "900", color: COLORS.text },
  prodCod: { fontSize: 12, color: COLORS.textMuted, marginTop: 3, fontFamily: "monospace" },
  estoqueBox: { backgroundColor: COLORS.cream, borderRadius: 12, padding: 12, alignItems: "center", minWidth: 64 },
  estoqueNum: { fontSize: 26, fontWeight: "900", color: COLORS.orange },
  estoqueLabel: { fontSize: 11, color: COLORS.textMuted },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 14 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 },
  rowLabel: { fontSize: 13, color: COLORS.textMuted },
  rowValue: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginTop: 4 },
  empty: { backgroundColor: "#fff", borderRadius: 12, padding: 18, alignItems: "center", borderWidth: 1, borderColor: COLORS.border },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  posCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  posCode: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  posQtd: { fontSize: 16, fontWeight: "900", color: COLORS.orange },
  movCard: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#fff", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: COLORS.border },
  movTipo: { fontSize: 13, color: COLORS.textMuted, fontWeight: "600" },
  movQtd: { fontSize: 13, fontWeight: "800", color: COLORS.text },
});
