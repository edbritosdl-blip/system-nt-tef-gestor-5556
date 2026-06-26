import * as SecureStore from "expo-secure-store";

// ─── Configuração do servidor (URL do Gestor NT-TEF) ──────────────────────────
// O coletor NÃO tem banco próprio: ele consome a API do Gestor via esta URL,
// que o próprio Edson configura apontando para o domínio onde hospeda o gestor.

const SERVER_URL_KEY = "nt_tef_server_url";
const DEPOSITANTE_KEY = "nt_tef_depositante";
const DEPOSITANTE_NOME_KEY = "nt_tef_depositante_nome";

let cachedUrl: string | null = null;

export async function getServerUrl(): Promise<string | null> {
  if (cachedUrl) return cachedUrl;
  const v = await SecureStore.getItemAsync(SERVER_URL_KEY);
  cachedUrl = v;
  return v;
}

export async function setServerUrl(url: string): Promise<string> {
  // normaliza: remove barra final e garante protocolo
  let u = url.trim();
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  u = u.replace(/\/+$/, "");
  await SecureStore.setItemAsync(SERVER_URL_KEY, u);
  cachedUrl = u;
  return u;
}

export async function clearServerUrl() {
  await SecureStore.deleteItemAsync(SERVER_URL_KEY);
  cachedUrl = null;
}

// ─── Depositante selecionado ──────────────────────────────────────────────────
export async function getDepositante(): Promise<{ id: number; nome: string } | null> {
  const id = await SecureStore.getItemAsync(DEPOSITANTE_KEY);
  const nome = await SecureStore.getItemAsync(DEPOSITANTE_NOME_KEY);
  if (!id) return null;
  return { id: Number(id), nome: nome ?? "" };
}

export async function setDepositante(id: number, nome: string) {
  await SecureStore.setItemAsync(DEPOSITANTE_KEY, String(id));
  await SecureStore.setItemAsync(DEPOSITANTE_NOME_KEY, nome);
}

export async function clearDepositante() {
  await SecureStore.deleteItemAsync(DEPOSITANTE_KEY);
  await SecureStore.deleteItemAsync(DEPOSITANTE_NOME_KEY);
}

// ─── Teste de conexão ─────────────────────────────────────────────────────────
export async function testConnection(url: string): Promise<{ ok: boolean; message: string }> {
  try {
    let u = url.trim();
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    u = u.replace(/\/+$/, "");
    const res = await fetch(`${u}/api/health`, { method: "GET" });
    if (res.ok) {
      const j = await res.json().catch(() => ({}));
      if ((j as any)?.status === "ok") return { ok: true, message: "Conexão estabelecida com o Gestor NT-TEF." };
      return { ok: true, message: "Servidor respondeu." };
    }
    return { ok: false, message: `Servidor respondeu com status ${res.status}.` };
  } catch (e: any) {
    return { ok: false, message: e?.message ?? "Não foi possível conectar." };
  }
}
