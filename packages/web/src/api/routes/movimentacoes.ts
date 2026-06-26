import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, gte, lte } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const movimentacoesRoutes = new Hono()
  .use(requireAuth)
  .post("/importar-ajustes", async (c) => {
    const body = await c.req.json();
    const { depositanteId, ajustes, userId } = body as {
      depositanteId: number;
      userId: string;
      ajustes: Array<{
        codigo: string;
        tipo: string;
        quantidade: number;
        motivo?: string;
      }>;
    };
    if (!depositanteId || !Array.isArray(ajustes) || ajustes.length === 0) {
      return c.json({ message: "Dados inválidos" }, 400);
    }
    let processados = 0;
    const erros: string[] = [];
    const naoEncontrados: string[] = [];

    for (const a of ajustes) {
      try {
        const codigo = String(a.codigo ?? "").trim();
        const tipoRaw = String(a.tipo ?? "").trim().toLowerCase();
        const quantidade = Number(a.quantidade ?? 0);

        if (!codigo) { erros.push("Linha sem código ignorada"); continue; }
        if (isNaN(quantidade) || quantidade <= 0) { erros.push(`${codigo}: quantidade inválida`); continue; }

        // Normaliza tipo aceito
        const tiposValidos = ["entrada_manual", "saida_manual", "ajuste_positivo", "ajuste_negativo"];
        let tipo = tiposValidos.includes(tipoRaw) ? tipoRaw : null;
        if (!tipo) {
          // aceita atalhos: entrada, saida, positivo, negativo
          if (tipoRaw.startsWith("entrada")) tipo = "entrada_manual";
          else if (tipoRaw.startsWith("saida") || tipoRaw.startsWith("saída")) tipo = "saida_manual";
          else if (tipoRaw.startsWith("positivo") || tipoRaw === "+") tipo = "ajuste_positivo";
          else if (tipoRaw.startsWith("negativo") || tipoRaw === "-") tipo = "ajuste_negativo";
          else { erros.push(`${codigo}: tipo inválido "${a.tipo}"`); continue; }
        }

        const [produto] = await db.select().from(schema.produtos)
          .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.codigo, codigo)));

        if (!produto) {
          // tenta por EAN
          const [porEan] = await db.select().from(schema.produtos)
            .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ean, codigo)));
          if (!porEan) { naoEncontrados.push(codigo); continue; }
          Object.assign(produto ?? {}, porEan);
        }

        const prod = produto;
        const anterior = prod.estoqueAtual ?? 0;
        let novo = anterior;
        if (tipo === "entrada_manual" || tipo === "ajuste_positivo") novo = anterior + quantidade;
        if (tipo === "saida_manual" || tipo === "ajuste_negativo") novo = Math.max(0, anterior - quantidade);

        await db.update(schema.produtos)
          .set({ estoqueAtual: novo, updatedAt: new Date() })
          .where(eq(schema.produtos.id, prod.id));

        await db.insert(schema.movimentacoes).values({
          depositanteId,
          produtoId: prod.id,
          tipo,
          quantidade,
          quantidadeAnterior: anterior,
          quantidadePos: novo,
          valorUnitario: prod.precoCompra,
          motivo: a.motivo ? String(a.motivo).trim() : "Importação em lote",
          userId,
        });

        await db.insert(schema.auditLog).values({
          userId,
          depositanteId,
          acao: tipo,
          entidade: "produto",
          entidadeId: String(prod.id),
          dadosAntes: JSON.stringify({ estoque: anterior }),
          dadosDepois: JSON.stringify({ estoque: novo }),
        });

        processados++;
      } catch (e: any) {
        erros.push(String(e?.message ?? e));
      }
    }
    return c.json({ processados, erros, naoEncontrados }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const { depositanteId, produtoId, tipo, quantidade, motivo, posicaoId, userId } = body;
    const [produto] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, produtoId));
    if (!produto) return c.json({ message: "Produto não encontrado" }, 404);
    const anterior = produto.estoqueAtual ?? 0;
    let novo = anterior;
    if (tipo.includes("entrada") || tipo === "ajuste_positivo") novo = anterior + quantidade;
    if (tipo.includes("saida") || tipo === "ajuste_negativo") novo = Math.max(0, anterior - quantidade);
    await db.update(schema.produtos).set({ estoqueAtual: novo, updatedAt: new Date() }).where(eq(schema.produtos.id, produtoId));
    const [mov] = await db.insert(schema.movimentacoes).values({
      depositanteId, produtoId, tipo, quantidade,
      quantidadeAnterior: anterior, quantidadePos: novo,
      valorUnitario: produto.precoCompra, motivo, userId,
    }).returning();
    return c.json({ movimentacao: mov }, 201);
  })
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const limit = Number(c.req.query("limit") ?? 100);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");

    const conditions = [];
    if (depositanteId) conditions.push(eq(schema.movimentacoes.depositanteId, depositanteId));
    if (dataInicio) conditions.push(gte(schema.movimentacoes.createdAt, new Date(dataInicio)));
    if (dataFim) {
      const fim = new Date(dataFim);
      fim.setHours(23, 59, 59, 999);
      conditions.push(lte(schema.movimentacoes.createdAt, fim));
    }

    const rows = await db
      .select({
        id: schema.movimentacoes.id,
        depositanteId: schema.movimentacoes.depositanteId,
        produtoId: schema.movimentacoes.produtoId,
        tipo: schema.movimentacoes.tipo,
        quantidade: schema.movimentacoes.quantidade,
        quantidadeAnterior: schema.movimentacoes.quantidadeAnterior,
        quantidadePos: schema.movimentacoes.quantidadePos,
        valorUnitario: schema.movimentacoes.valorUnitario,
        nfeId: schema.movimentacoes.nfeId,
        posicaoId: schema.movimentacoes.posicaoId,
        motivo: schema.movimentacoes.motivo,
        observacao: schema.movimentacoes.observacao,
        userId: schema.movimentacoes.userId,
        createdAt: schema.movimentacoes.createdAt,
        produtoCodigo: schema.produtos.codigo,
        produtoDescricao: schema.produtos.descricao,
        produtoEan: schema.produtos.ean,
        nfeNumero: schema.nfes.numero,
      })
      .from(schema.movimentacoes)
      .leftJoin(schema.produtos, eq(schema.movimentacoes.produtoId, schema.produtos.id))
      .leftJoin(schema.nfes, eq(schema.movimentacoes.nfeId, schema.nfes.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(schema.movimentacoes.createdAt))
      .limit(limit);

    return c.json({ movimentacoes: rows }, 200);
  })
  .post("/ajuste", async (c) => {
    const body = await c.req.json();
    const { depositanteId, produtoId, tipo, quantidade, motivo, observacao, userId } = body;
    // Get current stock
    const [produto] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, produtoId));
    if (!produto) return c.json({ message: "Produto não encontrado" }, 404);
    const anterior = produto.estoqueAtual ?? 0;
    const novo = tipo === "ajuste_entrada" ? anterior + quantidade : anterior - quantidade;
    // Update stock
    await db.update(schema.produtos).set({ estoqueAtual: novo, updatedAt: new Date() }).where(eq(schema.produtos.id, produtoId));
    // Record movement
    const [mov] = await db.insert(schema.movimentacoes).values({
      depositanteId,
      produtoId,
      tipo,
      quantidade,
      quantidadeAnterior: anterior,
      quantidadePos: novo,
      valorUnitario: produto.precoCompra,
      motivo,
      observacao,
      userId,
    }).returning();
    // Audit log
    await db.insert(schema.auditLog).values({
      userId,
      depositanteId,
      acao: tipo,
      entidade: "produto",
      entidadeId: String(produtoId),
      dadosAntes: JSON.stringify({ estoque: anterior }),
      dadosDepois: JSON.stringify({ estoque: novo }),
    });
    return c.json({ movimentacao: mov }, 201);
  })
  .get("/produto/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const rows = await db.select().from(schema.movimentacoes)
      .where(eq(schema.movimentacoes.produtoId, id))
      .orderBy(desc(schema.movimentacoes.createdAt))
      .limit(50);
    return c.json({ movimentacoes: rows }, 200);
  });
