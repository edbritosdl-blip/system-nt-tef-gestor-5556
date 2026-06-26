import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const inventariosRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const rows = await db.select().from(schema.inventarios)
      .where(depositanteId ? eq(schema.inventarios.depositanteId, depositanteId) : undefined)
      .orderBy(desc(schema.inventarios.createdAt));
    return c.json({ inventarios: rows }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const { depositanteId, nome, tipo, filtroCategoria, filtroPosicao, userId } = body;
    const [inv] = await db.insert(schema.inventarios).values({ depositanteId, nome, tipo, filtroCategoria, filtroPosicao, userId }).returning();
    // Create items from current stock
    const produtos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true)));
    const filtered = filtroCategoria ? produtos.filter(p => p.categoria === filtroCategoria) : produtos;
    if (filtered.length > 0) {
      await db.insert(schema.inventarioItens).values(
        filtered.map(p => ({ inventarioId: inv.id, produtoId: p.id, quantidadeSistema: p.estoqueAtual }))
      );
    }
    return c.json({ inventario: inv }, 201);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [inv] = await db.select().from(schema.inventarios).where(eq(schema.inventarios.id, id));
    if (!inv) return c.json({ message: "Não encontrado" }, 404);
    const itens = await db.select().from(schema.inventarioItens).where(eq(schema.inventarioItens.inventarioId, id));
    return c.json({ inventario: inv, itens }, 200);
  })
  .post("/:id/contar", async (c) => {
    const invId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { itemId, quantidadeContada, userId } = body;
    const [item] = await db.select().from(schema.inventarioItens).where(eq(schema.inventarioItens.id, itemId));
    if (!item) return c.json({ message: "Item não encontrado" }, 404);
    const diferenca = quantidadeContada - (item.quantidadeSistema ?? 0);
    const [updated] = await db.update(schema.inventarioItens)
      .set({ quantidadeContada, diferenca, userId, contadoAt: new Date() })
      .where(eq(schema.inventarioItens.id, itemId)).returning();
    return c.json({ item: updated }, 200);
  })
  .post("/:id/aplicar-ajustes", async (c) => {
    const invId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { userId } = body;
    const [inv] = await db.select().from(schema.inventarios).where(eq(schema.inventarios.id, invId));
    if (!inv) return c.json({ message: "Não encontrado" }, 404);
    const itens = await db.select().from(schema.inventarioItens)
      .where(and(eq(schema.inventarioItens.inventarioId, invId)));
    for (const item of itens) {
      if (item.quantidadeContada === null || item.diferenca === null || item.diferenca === 0) continue;
      await db.update(schema.produtos).set({ estoqueAtual: item.quantidadeContada!, updatedAt: new Date() })
        .where(eq(schema.produtos.id, item.produtoId));
      await db.update(schema.inventarioItens).set({ ajustado: true }).where(eq(schema.inventarioItens.id, item.id));
      await db.insert(schema.movimentacoes).values({
        depositanteId: inv.depositanteId,
        produtoId: item.produtoId,
        tipo: "inventario",
        quantidade: Math.abs(item.diferenca!),
        quantidadeAnterior: item.quantidadeSistema,
        quantidadePos: item.quantidadeContada,
        motivo: `Inventário #${invId}`,
        userId,
      });
    }
    await db.update(schema.inventarios).set({ status: "encerrado", encerradoAt: new Date() }).where(eq(schema.inventarios.id, invId));
    return c.json({ success: true }, 200);
  });
