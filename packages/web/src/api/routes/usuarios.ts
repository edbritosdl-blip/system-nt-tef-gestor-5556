import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import * as authSchema from "../database/auth-schema";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";
// @ts-ignore
import { hashPassword } from "better-auth/crypto";

export const usuariosRoutes = new Hono()
  .use(requireAuth)
  // Perfil do usuário logado (usado pelo Coletor RF para identificar role)
  .get("/me", async (c) => {
    const user = c.get("user" as never) as any;
    if (!user?.id) return c.json({ message: "Não autorizado" }, 401);
    const [perfil] = await db.select().from(schema.userProfiles)
      .where(eq(schema.userProfiles.userId, user.id)).limit(1);
    return c.json({
      id: user.id,
      nome: user.name ?? null,
      email: user.email ?? null,
      role: perfil?.role ?? "operador",
      depositanteId: perfil?.depositanteId ?? null,
      ativo: perfil?.ativo ?? true,
    }, 200);
  })
  .get("/", async (c) => {
    // Join userProfiles with better-auth users table
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const perfis = await db.select().from(schema.userProfiles)
      .where(depositanteId ? eq(schema.userProfiles.depositanteId, depositanteId) : undefined);

    // Try to enrich with user name/email from better-auth users table
    try {
      const userRows = await db.select().from(authSchema.user);
      const userMap = Object.fromEntries(userRows.map((u: any) => [u.id, u]));
      const enriched = perfis.map((p: any) => {
        const u = userMap[p.userId] ?? {};
        return { ...p, nome: u.name ?? null, email: u.email ?? null };
      });
      return c.json({ usuarios: enriched }, 200);
    } catch {
      return c.json({ usuarios: perfis }, 200);
    }
  })
  .post("/criar", async (c) => {
    const { nome, email, senha, perfil, depositanteId } = await c.req.json();
    if (!nome || !email || !senha || !perfil) {
      return c.json({ error: "Campos obrigatórios: nome, email, senha, perfil" }, 400);
    }
    // Check if email already exists
    const existing = await db.select().from(authSchema.user).where(eq(authSchema.user.email, email));
    if (existing.length > 0) {
      return c.json({ error: "E-mail já cadastrado no sistema" }, 409);
    }
    // Hash password using better-auth's own algorithm
    const hashedPassword = await hashPassword(senha);
    const userId = crypto.randomUUID();
    // Insert into better-auth user table
    await db.insert(authSchema.user).values({
      id: userId,
      name: nome,
      email,
      emailVerified: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // Insert into better-auth account table (credential provider)
    await db.insert(authSchema.account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hashedPassword,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // Insert userProfile
    const [profile] = await db.insert(schema.userProfiles).values({
      userId,
      depositanteId: depositanteId ? Number(depositanteId) : null,
      role: perfil,
    }).returning();
    return c.json({ usuario: { ...profile, nome, email } }, 201);
  })
  .get("/perfis", async (c) => {
    const rows = await db.select().from(schema.userProfiles)
      .where(eq(schema.userProfiles.ativo, true));
    return c.json({ perfis: rows }, 200);
  })
  .post("/perfis", async (c) => {
    const body = await c.req.json();
    const [row] = await db.insert(schema.userProfiles).values(body).returning();
    return c.json({ perfil: row }, 201);
  })
  .put("/perfis/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db.update(schema.userProfiles).set(body).where(eq(schema.userProfiles.id, id)).returning();
    return c.json({ perfil: row }, 200);
  })
  // ─── Atualizar usuário (dados + senha opcional) ───────────────────────────
  .put("/:userId", async (c) => {
    const userId = c.req.param("userId");
    const { nome, email, senha, perfil, depositanteId } = await c.req.json();

    // Atualiza tabela better-auth user
    const userUpdate: Record<string, any> = { updatedAt: new Date() };
    if (nome) userUpdate.name = nome;
    if (email) {
      // Verifica se email já existe em outro usuário
      const existing = await db.select().from(authSchema.user)
        .where(eq(authSchema.user.email, email));
      if (existing.length > 0 && existing[0].id !== userId) {
        return c.json({ error: "E-mail já está em uso por outro usuário" }, 409);
      }
      userUpdate.email = email;
    }
    await db.update(authSchema.user).set(userUpdate).where(eq(authSchema.user.id, userId));

    // Atualiza senha se fornecida
    if (senha && senha.trim().length >= 6) {
      const hashedPassword = await hashPassword(senha.trim());
      await db.update(authSchema.account)
        .set({ password: hashedPassword, updatedAt: new Date() })
        .where(eq(authSchema.account.userId, userId));
    }

    // Atualiza perfil
    const profileUpdate: Record<string, any> = {};
    if (perfil) profileUpdate.role = perfil;
    if (depositanteId !== undefined) profileUpdate.depositanteId = depositanteId ? Number(depositanteId) : null;

    if (Object.keys(profileUpdate).length > 0) {
      await db.update(schema.userProfiles)
        .set(profileUpdate)
        .where(eq(schema.userProfiles.userId, userId));
    }

    return c.json({ ok: true }, 200);
  })

  // ─── Excluir usuário ───────────────────────────────────────────────────────
  .delete("/:userId", async (c) => {
    const userId = c.req.param("userId");

    // Remove perfil, account e user
    await db.delete(schema.userProfiles).where(eq(schema.userProfiles.userId, userId));
    await db.delete(authSchema.account).where(eq(authSchema.account.userId, userId));
    await db.delete(authSchema.user).where(eq(authSchema.user.id, userId));

    return c.json({ ok: true }, 200);
  })

  .get("/auditoria", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const rows = await db.select().from(schema.auditLog)
      .where(depositanteId ? eq(schema.auditLog.depositanteId, depositanteId) : undefined)
      .orderBy(schema.auditLog.createdAt)
      .limit(500);
    return c.json({ logs: rows }, 200);
  });
