import { getServerUrl } from "./config";
import { getToken } from "./auth";

// Cliente HTTP leve com URL de servidor dinâmica (configurada pelo usuário)
// e token Bearer do better-auth. Substitui o hono client estático.

export class NoServerError extends Error {
  constructor() {
    super("Servidor não configurado");
    this.name = "NoServerError";
  }
}

async function buildUrl(path: string, query?: Record<string, any>): Promise<string> {
  const base = await getServerUrl();
  if (!base) throw new NoServerError();
  const qs = query
    ? "?" +
      Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join("&")
    : "";
  const p = path.startsWith("/") ? path : "/" + path;
  return `${base}/api${p}${qs}`;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getToken();
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

async function handle(res: Response): Promise<any> {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `Erro ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export const apiClient = {
  async get(path: string, query?: Record<string, any>) {
    const url = await buildUrl(path, query);
    const res = await fetch(url, { method: "GET", headers: await authHeaders() });
    return handle(res);
  },
  async post(path: string, body?: any, query?: Record<string, any>) {
    const url = await buildUrl(path, query);
    const res = await fetch(url, {
      method: "POST",
      headers: await authHeaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return handle(res);
  },
  async put(path: string, body?: any) {
    const url = await buildUrl(path);
    const res = await fetch(url, {
      method: "PUT",
      headers: await authHeaders(),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return handle(res);
  },
};
