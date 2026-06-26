import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const empresasGrupoRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const rows = await db.select().from(schema.empresasGrupo)
      .where(eq(schema.empresasGrupo.ativo, true))
      .orderBy(schema.empresasGrupo.principal);
    return c.json({ empresas: rows }, 200);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.empresasGrupo).where(eq(schema.empresasGrupo.id, id));
    if (!row) return c.json({ message: "Empresa não encontrada" }, 404);
    return c.json({ empresa: row }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    // Se for marcada como principal, remove o flag das outras
    if (body.principal) {
      await db.update(schema.empresasGrupo).set({ principal: false });
    }
    const [row] = await db.insert(schema.empresasGrupo).values({
      ...body,
      ativo: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).returning();
    return c.json({ empresa: row }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    if (body.principal) {
      await db.update(schema.empresasGrupo).set({ principal: false });
    }
    const [row] = await db.update(schema.empresasGrupo)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(schema.empresasGrupo.id, id))
      .returning();
    return c.json({ empresa: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    // Não permite remover a empresa principal
    const [row] = await db.select().from(schema.empresasGrupo).where(eq(schema.empresasGrupo.id, id));
    if (row?.principal) return c.json({ message: "Não é possível remover a empresa principal do grupo" }, 400);
    await db.update(schema.empresasGrupo).set({ ativo: false }).where(eq(schema.empresasGrupo.id, id));
    return c.json({ success: true }, 200);
  });
