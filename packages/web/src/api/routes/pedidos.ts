import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const pedidosRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const rows = await db.select().from(schema.pedidosCompra)
      .where(depositanteId ? eq(schema.pedidosCompra.depositanteId, depositanteId) : undefined)
      .orderBy(desc(schema.pedidosCompra.createdAt));
    return c.json({ pedidos: rows }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const numero = `PC-${Date.now()}`;
    const [pedido] = await db.insert(schema.pedidosCompra).values({ ...body, numero }).returning();
    if (body.itens?.length) {
      await db.insert(schema.pedidoItens).values(body.itens.map((i: any) => ({ ...i, pedidoId: pedido.id })));
    }
    return c.json({ pedido }, 201);
  })
  .post("/gerar-automatico", async (c) => {
    const body = await c.req.json();
    const { depositanteId, userId } = body;
    // Find products below minimum
    const produtos = await db.select().from(schema.produtos)
      .where(eq(schema.produtos.depositanteId, depositanteId));
    const abaixoMin = produtos.filter(p =>
      p.ativo && p.estoqueAtual !== null && p.estoqueMinimo !== null &&
      p.estoqueAtual! <= p.estoqueMinimo!
    );
    if (abaixoMin.length === 0) return c.json({ message: "Nenhum produto abaixo do mínimo", pedido: null }, 200);
    const numero = `PC-AUTO-${Date.now()}`;
    const [pedido] = await db.insert(schema.pedidosCompra).values({
      depositanteId,
      numero,
      tipo: "automatico",
      status: "rascunho",
      userId,
    }).returning();
    const itens = abaixoMin.map(p => ({
      pedidoId: pedido.id,
      produtoId: p.id,
      quantidadeSolicitada: (p.estoqueMaximo ?? 0) - (p.estoqueAtual ?? 0),
      valorUnitario: p.precoCompra,
    }));
    await db.insert(schema.pedidoItens).values(itens);
    return c.json({ pedido, itens }, 201);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [pedido] = await db.select().from(schema.pedidosCompra).where(eq(schema.pedidosCompra.id, id));
    if (!pedido) return c.json({ message: "Não encontrado" }, 404);
    const itens = await db.select().from(schema.pedidoItens).where(eq(schema.pedidoItens.pedidoId, id));
    return c.json({ pedido, itens }, 200);
  })
  .put("/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    const { status } = await c.req.json();
    const [row] = await db.update(schema.pedidosCompra).set({ status, atualizadoAt: new Date() }).where(eq(schema.pedidosCompra.id, id)).returning();
    return c.json({ pedido: row }, 200);
  });
