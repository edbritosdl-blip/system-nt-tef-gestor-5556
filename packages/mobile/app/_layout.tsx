import { Slot, router, useSegments } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { OneDollarStatsProvider } from "../lib/analytics";
import { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import appJson from "../app.json";
import { getServerUrl } from "../lib/config";
import { getToken } from "../lib/auth";

const queryClient = new QueryClient();
const applicationId = appJson.expo.extra.applicationId ?? "";
const hostname = applicationId ? `${applicationId}-mobile` : "localhost";

function AuthGuard() {
  const segments = useSegments();
  const [ready, setReady] = useState(false);
  const [hasServer, setHasServer] = useState(false);
  const [hasToken, setHasToken] = useState(false);

  async function refresh() {
    const url = await getServerUrl();
    const token = await getToken();
    setHasServer(!!url);
    setHasToken(!!token);
    setReady(true);
  }

  useEffect(() => {
    refresh();
  }, [segments]);

  useEffect(() => {
    if (!ready) return;
    const seg0 = segments[0];
    const inConfig = seg0 === "config";
    const inAuth = seg0 === "(auth)";

    if (!hasServer && !inConfig) {
      router.replace("/config");
      return;
    }
    if (hasServer && !hasToken && !inAuth && !inConfig) {
      router.replace("/(auth)/login");
      return;
    }
    if (hasServer && hasToken && (inAuth || inConfig)) {
      router.replace("/(tabs)/dashboard");
      return;
    }
  }, [ready, hasServer, hasToken, segments]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#3D1F00" }}>
        <ActivityIndicator color="#E87722" size="large" />
      </View>
    );
  }

  return <Slot />;
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <OneDollarStatsProvider
        config={{
          hostname,
          collectorUrl: "https://r.lilstts.com/events",
          devmode: true,
        }}
      >
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AuthGuard />
          </QueryClientProvider>
        </SafeAreaProvider>
      </OneDollarStatsProvider>
    </ErrorBoundary>
  );
}
