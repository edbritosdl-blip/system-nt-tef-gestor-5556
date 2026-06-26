import * as SecureStore from "expo-secure-store";
import { apiClient } from "./client";

// ─── Fila offline estruturada (Fase 2: sincronização automática) ──────────────
// Quando o coletor está sem conexão, as ações (ajustes, movimentações, bipagens)
// são enfileiradas localmente e reenviadas quando a conexão volta.
//
// Cada item: { id, path, method, body, createdAt, tentativas }
// A sincronização é manual (botão) nesta versão e automática quando online.

const QUEUE_KEY = "nt_tef_offline_queue";

export type QueueItem = {
  id: string;
  path: string;
  method: "POST" | "PUT";
  body: any;
  label: string; // descrição legível para o operador
  createdAt: number;
  tentativas: number;
};

export async function getQueue(): Promise<QueueItem[]> {
  try {
    const raw = await SecureStore.getItemAsync(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveQueue(items: QueueItem[]) {
  await SecureStore.setItemAsync(QUEUE_KEY, JSON.stringify(items));
}

export async function enqueue(item: Omit<QueueItem, "id" | "createdAt" | "tentativas">) {
  const queue = await getQueue();
  queue.push({
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    tentativas: 0,
  });
  await saveQueue(queue);
}

export async function queueCount(): Promise<number> {
  return (await getQueue()).length;
}

// Tenta enviar o que estiver na fila. Retorna quantos foram enviados com sucesso.
export async function syncQueue(): Promise<{ sucesso: number; falhas: number }> {
  const queue = await getQueue();
  if (queue.length === 0) return { sucesso: 0, falhas: 0 };

  const restantes: QueueItem[] = [];
  let sucesso = 0;
  let falhas = 0;

  for (const item of queue) {
    try {
      if (item.method === "POST") await apiClient.post(item.path, item.body);
      else await apiClient.put(item.path, item.body);
      sucesso++;
    } catch {
      falhas++;
      restantes.push({ ...item, tentativas: item.tentativas + 1 });
    }
  }

  await saveQueue(restantes);
  return { sucesso, falhas };
}

export async function clearQueue() {
  await saveQueue([]);
}
