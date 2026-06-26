import { Stack } from "expo-router";
import { COLORS } from "../../lib/theme";

export default function OpLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.brown },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "800" },
        headerBackTitle: "Voltar",
      }}
    >
      <Stack.Screen name="separacao" options={{ title: "Separação / Picking" }} />
      <Stack.Screen name="checkout" options={{ title: "Recebimento" }} />
      <Stack.Screen name="inventario" options={{ title: "Inventário Cíclico" }} />
      <Stack.Screen name="ajuste" options={{ title: "Ajuste de Estoque" }} />
      <Stack.Screen name="movimentacao" options={{ title: "Mover Posição" }} />
      <Stack.Screen name="etiquetas" options={{ title: "Etiquetas Térmicas" }} />
      <Stack.Screen name="aprovacoes" options={{ title: "Aprovações" }} />
    </Stack>
  );
}
