import { drizzle } from "drizzle-orm/libsql";
import { createClient } from "@libsql/client/http";
import * as schema from "./schema";

function makeClient() {
  return createClient({
    url: process.env.DATABASE_URL!,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
}

// Usar @libsql/client/http: sem keep-alive WebSocket, sem ECONNRESET por idle
let _client = makeClient();

// Wrapper que recria o cliente em caso de falha
async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err: any) {
      const isConnErr =
        err?.code === "ECONNRESET" ||
        err?.message?.includes("ECONNRESET") ||
        err?.message?.includes("socket") ||
        err?.message?.includes("connection") ||
        err?.message?.includes("fetch");
      if (isConnErr && i < attempts - 1) {
        console.warn(`[DB] Conexão falhou (tentativa ${i + 1}/${attempts}), reconectando...`);
        _client = makeClient();
        await new Promise(r => setTimeout(r, 300 * (i + 1)));
      } else {
        throw err;
      }
    }
  }
  throw new Error("DB: todas as tentativas falharam");
}

export { withRetry };

export const db = drizzle(_client, { schema });
