import { createMiddleware } from "hono/factory";
import { auth } from "../auth";
import { db } from "../database";
import { session as sessionTable, user as userTable } from "../database/auth-schema";
import { eq } from "drizzle-orm";

export const authMiddleware = createMiddleware(async (c, next) => {
  // Tentativa 1: Better Auth (lê cookie ou Bearer do header)
  try {
    const s = await auth.api.getSession({ headers: c.req.raw.headers });
    if (s?.user) {
      c.set("user", s.user);
      c.set("session", s.session ?? null);
      return next();
    }
  } catch (err: any) {
    console.warn("[authMiddleware] Better Auth falhou:", err?.message ?? err);
  }

  // Tentativa 2: validar Bearer token diretamente no banco (fallback p/ ECONNRESET)
  try {
    const authHeader = c.req.header("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (token) {
      const [sess] = await db.select().from(sessionTable).where(eq(sessionTable.token, token)).limit(1);
      if (sess && sess.expiresAt > new Date()) {
        const [u] = await db.select().from(userTable).where(eq(userTable.id, sess.userId)).limit(1);
        if (u) {
          c.set("user", u as any);
          c.set("session", sess as any);
          return next();
        }
      }
    }
  } catch (err2: any) {
    console.warn("[authMiddleware] Fallback Bearer falhou:", err2?.message ?? err2);
  }

  c.set("user", null);
  c.set("session", null);
  return next();
});

export const requireAuth = createMiddleware(async (c, next) => {
  if (!c.get("user")) return c.json({ message: "Não autorizado" }, 401);
  return next();
});
