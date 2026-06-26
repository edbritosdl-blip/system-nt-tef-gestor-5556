import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const depositantesRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const rows = await db.select().from(schema.depositantes).orderBy(schema.depositantes.razaoSocial);
    return c.json({ depositantes: rows }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const [row] = await db.insert(schema.depositantes).values(body).returning();
    return c.json({ depositante: row }, 201);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.depositantes).where(eq(schema.depositantes.id, id));
    if (!row) return c.json({ message: "Não encontrado" }, 404);
    return c.json({ depositante: row }, 200);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db.update(schema.depositantes).set({ ...body, updatedAt: new Date() }).where(eq(schema.depositantes.id, id)).returning();
    return c.json({ depositante: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.update(schema.depositantes).set({ ativo: false }).where(eq(schema.depositantes.id, id));
    return c.json({ success: true }, 200);
  });
