import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const etiquetasRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const rows = await db.select().from(schema.labelTemplates)
      .where(eq(schema.labelTemplates.ativo, true));
    return c.json({ templates: rows }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const [row] = await db.insert(schema.labelTemplates).values(body).returning();
    return c.json({ template: row }, 201);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db.update(schema.labelTemplates).set(body).where(eq(schema.labelTemplates.id, id)).returning();
    return c.json({ template: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.update(schema.labelTemplates).set({ ativo: false }).where(eq(schema.labelTemplates.id, id));
    return c.json({ success: true }, 200);
  })
  // Generate barcode/QRCode data for a product
  .get("/produto/:id/gerar", async (c) => {
    const id = Number(c.req.param("id"));
    const [produto] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, id));
    if (!produto) return c.json({ message: "Produto não encontrado" }, 404);
    return c.json({
      produto,
      codigos: {
        ean13: produto.ean ?? "",
        dun14: produto.dun ?? `0${produto.ean ?? ""}`,
        qrcode: JSON.stringify({ id: produto.id, codigo: produto.codigo, descricao: produto.descricao }),
        code128: produto.codigo,
      }
    }, 200);
  })
  // GET /templates — list all active templates (alias for GET /)
  .get("/templates", async (c) => {
    const depositanteId = c.req.query("depositanteId") ? Number(c.req.query("depositanteId")) : null;
    const rows = await db.select().from(schema.labelTemplates)
      .where(eq(schema.labelTemplates.ativo, true));
    const filtered = depositanteId
      ? rows.filter(r => r.depositanteId === depositanteId || r.depositanteId === null)
      : rows;
    return c.json({ templates: filtered }, 200);
  })
  // POST /importar-modelo — save an image-based label template
  .post("/importar-modelo", async (c) => {
    const body = await c.req.json();
    const { nome, imagemBase64, larguraMm, alturaMm, depositanteId } = body as {
      nome: string;
      imagemBase64: string;
      larguraMm: number;
      alturaMm: number;
      depositanteId?: number;
    };
    if (!nome || !imagemBase64) return c.json({ message: "nome e imagemBase64 são obrigatórios" }, 400);
    const [row] = await db.insert(schema.labelTemplates).values({
      nome,
      imagemBase64,
      larguraMm: larguraMm ?? 80,
      alturaMm: alturaMm ?? 40,
      depositanteId: depositanteId ?? null,
    }).returning();
    return c.json({ template: row }, 201);
  });
