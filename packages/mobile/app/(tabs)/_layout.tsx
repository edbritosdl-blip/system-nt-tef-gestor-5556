import { Tabs } from "expo-router";
import { View, Text } from "react-native";
import { COLORS } from "../../lib/theme";

const TabIcon = ({ emoji, focused }: { emoji: string; focused: boolean }) => (
  <View style={{ alignItems: "center", justifyContent: "center" }}>
    <Text style={{ fontSize: focused ? 22 : 20, opacity: focused ? 1 : 0.55 }}>{emoji}</Text>
  </View>
);

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.brown },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "800" },
        tabBarActiveTintColor: COLORS.orange,
        tabBarInactiveTintColor: "#9ca3af",
        tabBarStyle: { backgroundColor: "#fff", borderTopColor: "#f3f4f6", height: 62, paddingBottom: 8, paddingTop: 4 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "700" },
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: "NT-TEF Coletor", tabBarLabel: "Início",
        tabBarIcon: ({ focused }) => <TabIcon emoji="🏠" focused={focused} /> }} />
      <Tabs.Screen name="tarefas" options={{ title: "Minhas Tarefas", tabBarLabel: "Tarefas",
        tabBarIcon: ({ focused }) => <TabIcon emoji="📋" focused={focused} /> }} />
      <Tabs.Screen name="consulta" options={{ title: "Consulta Produto", tabBarLabel: "Consulta",
        tabBarIcon: ({ focused }) => <TabIcon emoji="🔍" focused={focused} /> }} />
      <Tabs.Screen name="operacoes" options={{ title: "Operações", tabBarLabel: "Operações",
        tabBarIcon: ({ focused }) => <TabIcon emoji="⚙️" focused={focused} /> }} />
      <Tabs.Screen name="mais" options={{ title: "Mais", tabBarLabel: "Mais",
        tabBarIcon: ({ focused }) => <TabIcon emoji="☰" focused={focused} /> }} />
    </Tabs>
  );
}
