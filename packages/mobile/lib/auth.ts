import * as SecureStore from "expo-secure-store";
import { getServerUrl } from "./config";

// ─── Autenticação do Coletor RF ───────────────────────────────────────────────
// Login usa os MESMOS usuários/perfis do Gestor NT-TEF (admin/operador/
// conferente/supervisor). O coletor autentica contra a API do gestor configurada
// pelo usuário e guarda o Bearer token (plugin bearer do better-auth).

const TOKEN_KEY = "nt_tef_auth_token";
const USER_KEY = "nt_tef_user";

export type ColetorUser = {
  id: string;
  name?: string;
  email: string;
  role?: string; // perfil: admin | supervisor | operador | conferente
};

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function clearToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(USER_KEY);
}

export async function getStoredUser(): Promise<ColetorUser | null> {
  const raw = await SecureStore.getItemAsync(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

async function setStoredUser(u: ColetorUser) {
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(u));
}

// ─── Login por e-mail/senha ───────────────────────────────────────────────────
export async function signIn(email: string, password: string): Promise<ColetorUser> {
  const base = await getServerUrl();
  if (!base) throw new Error("Configure o endereço do servidor antes de entrar.");

  const res = await fetch(`${base}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg = (data && (data.message || data.error?.message)) || "Credenciais inválidas";
    throw new Error(msg);
  }

  // O plugin bearer devolve o token no header set-auth-token
  const token = res.headers.get("set-auth-token");
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);

  const u: ColetorUser = {
    id: data?.user?.id ?? "",
    name: data?.user?.name,
    email: data?.user?.email ?? email,
  };

  // Busca o perfil (role) do usuário no gestor
  try {
    const perfilRes = await fetch(`${base}/api/usuarios/me`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (perfilRes.ok) {
      const pj = await perfilRes.json().catch(() => ({}));
      u.role = (pj as any)?.role;
      if ((pj as any)?.name && !u.name) u.name = (pj as any).nome;
    }
  } catch {
    // segue sem role — telas restringem por segurança no servidor
  }

  await setStoredUser(u);
  return u;
}

export async function signOut() {
  await clearToken();
}

export async function isAuthenticated(): Promise<boolean> {
  return !!(await getToken());
}
