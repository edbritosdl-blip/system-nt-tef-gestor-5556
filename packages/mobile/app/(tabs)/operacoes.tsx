import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { COLORS } from "../../lib/theme";
import { apiClient } from "../../lib/client";
import { useDepositante, useUser, isSupervisor } from "../../lib/hooks";

const OPS = [
  { key: "separacao", emoji: "📦", label: "Separação / Picking", desc: "Bipar itens de uma separação", rota: "/op/separacao" },
  { key: "checkout", emoji: "📥", label: "Recebimento / Checkout", desc: "Conferir entrada por bipagem", rota: "/op/checkout" },
  { key: "inventario", emoji: "🧮", label: "Inventário Cíclico", desc: "Contagem de itens", rota: "/op/inventario" },
  { key: "ajuste", emoji: "⚖️", label: "Ajuste de Estoque", desc: "Requer aprovação do supervisor", rota: "/op/ajuste", aprovacao: true },
  { key: "movimentacao", emoji: "🔄", label: "Mover entre Posições", desc: "Requer aprovação do supervisor", rota: "/op/movimentacao", aprovacao: true },
  { key: "etiquetas", emoji: "🏷️", label: "Etiquetas Térmicas", desc: "Gerar e imprimir etiquetas", rota: "/op/etiquetas" },
];

export default function Operacoes() {
  const dep = useDepositante();
  const user = useUser();
  const params = useLocalSearchParams<{ abrir?: string }>();
  const supervisor = isSupervisor(user?.role);

  const aprovQ = useQuery({
    queryKey: ["aprov-count", dep?.id],
    queryFn: () => apiClient.get("/aprovacoes-coletor/pendentes/count", { depositanteId: dep?.id }),
    enabled: !!dep?.id && supervisor,
  });
  const aprovCount = aprovQ.data?.count ?? 0;

  useEffect(() => {
    if (params.abrir) {
      const op = OPS.find((o) => o.key === params.abrir);
      if (op) router.push(op.rota as any);
    }
  }, [params.abrir]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {supervisor && (
        <TouchableOpacity style={styles.aprovCard} onPress={() => router.push("/op/aprovacoes")}>
          <View style={styles.aprovIcon}><Text style={{ fontSize: 22 }}>✅</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.aprovTitle}>Aprovações pendentes</Text>
            <Text style={styles.aprovDesc}>Ajustes e movimentações aguardando você</Text>
          </View>
          {aprovCount > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{aprovCount}</Text></View>}
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.sectionTitle}>Operações de armazém</Text>
      {OPS.map((op) => (
        <TouchableOpacity key={op.key} style={styles.opCard} onPress={() => router.push(op.rota as any)}>
          <View style={styles.opIcon}><Text style={{ fontSize: 24 }}>{op.emoji}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.opLabel}>{op.label}</Text>
            <Text style={styles.opDesc}>{op.desc}</Text>
          </View>
          {op.aprovacao && <View style={styles.lockBadge}><Text style={styles.lockText}>🔒</Text></View>}
          <Text style={styles.arrow}>›</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  aprovCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#ECFDF5", borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: "#A7F3D0" },
  aprovIcon: { width: 46, height: 46, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  aprovTitle: { fontSize: 15, fontWeight: "800", color: "#065F46" },
  aprovDesc: { fontSize: 12, color: "#047857", marginTop: 2 },
  badge: { backgroundColor: COLORS.red, borderRadius: 12, minWidth: 24, height: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: COLORS.text, marginTop: 6, marginBottom: 2 },
  opCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  opIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: COLORS.cream, alignItems: "center", justifyContent: "center" },
  opLabel: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  opDesc: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  lockBadge: { paddingHorizontal: 4 },
  lockText: { fontSize: 14 },
  arrow: { fontSize: 26, color: COLORS.orange, fontWeight: "300" },
});
