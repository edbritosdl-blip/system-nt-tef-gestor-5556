import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const devolucoesRoutes = new Hono()
  .use(requireAuth)

  // Listar devoluções
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const rows = await db.select().from(schema.devolucoes)
      .where(depositanteId ? eq(schema.devolucoes.depositanteId, depositanteId) : undefined)
      .orderBy(desc(schema.devolucoes.createdAt))
      .limit(100);
    return c.json({ devolucoes: rows }, 200);
  })

  // Iniciar devolução (cria em status pendente, retorna itens da NF para confirmação)
  .post("/iniciar", async (c) => {
    const { nfeId, tipo, motivo, itens, userId, depositanteId } = await c.req.json();
    if (!nfeId || !tipo) return c.json({ message: "nfeId e tipo obrigatórios" }, 400);

    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);

    const nfeItens = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.nfeId, nfeId));

    // Monta lista de itens a devolver
    let itensDevolver: typeof nfeItens = [];
    if (tipo === "total") {
      itensDevolver = nfeItens;
    } else {
      // Parcial: filtra apenas itens enviados com quantidade > 0
      itensDevolver = nfeItens.filter(item => {
        const enviado = itens?.find((i: any) => i.nfeItemId === item.id);
        return enviado && enviado.quantidade > 0;
      });
    }

    return c.json({
      nfe,
      itens: nfeItens,
      itensDevolver: itensDevolver.map(item => ({
        ...item,
        quantidadeDevolvida: tipo === "total"
          ? item.quantidade
          : (itens?.find((i: any) => i.nfeItemId === item.id)?.quantidade ?? 0),
      })),
      tipo,
      motivo,
    }, 200);
  })

  // Confirmar devolução (executa estorno)
  .post("/confirmar", async (c) => {
    const { nfeId, tipo, motivo, itens, userId, depositanteId } = await c.req.json();
    if (!nfeId || !itens?.length) return c.json({ message: "Dados inválidos" }, 400);

    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);

    // Cria registro de devolução
    const [dev] = await db.insert(schema.devolucoes).values({
      depositanteId: depositanteId ?? nfe.depositanteId,
      nfeId,
      tipo: tipo ?? "total",
      status: "confirmada",
      motivo: motivo ?? null,
      userId,
    }).returning();

    let estornosRealizados = 0;

    for (const itemDev of itens) {
      const { nfeItemId, quantidadeDevolvida } = itemDev;
      if (!quantidadeDevolvida || quantidadeDevolvida <= 0) continue;

      // Busca item da NF
      const [nfeItem] = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.id, nfeItemId));
      if (!nfeItem) continue;

      // Registra item de devolução
      await db.insert(schema.devolucaoItens).values({
        devolucaoId: dev.id,
        nfeItemId,
        produtoId: nfeItem.produtoId ?? null,
        codigo: nfeItem.codigo,
        descricao: nfeItem.descricao,
        quantidadeOriginal: nfeItem.quantidade ?? 0,
        quantidadeDevolvida,
      });

      // Estornar saldo do produto
      if (nfeItem.produtoId) {
        const [produto] = await db.select().from(schema.produtos)
          .where(eq(schema.produtos.id, nfeItem.produtoId));
        if (produto) {
          const anterior = produto.estoqueAtual ?? 0;
          const novo = Math.max(0, anterior - quantidadeDevolvida);
          await db.update(schema.produtos)
            .set({ estoqueAtual: novo, updatedAt: new Date() })
            .where(eq(schema.produtos.id, nfeItem.produtoId));
          await db.insert(schema.movimentacoes).values({
            depositanteId: nfe.depositanteId,
            produtoId: nfeItem.produtoId,
            tipo: "saida",
            quantidade: quantidadeDevolvida,
            quantidadeAnterior: anterior,
            quantidadePos: novo,
            nfeId,
            motivo: `Devolução ${tipo === "total" ? "total" : "parcial"} - NF ${nfe.numero ?? nfeId} | ${motivo ?? ""}`,
            userId,
          });
          estornosRealizados++;
        }
      }
    }

    // Atualiza status da NF
    const statusNfe = tipo === "total" ? "devolvida" : "devolvida_parcial";
    await db.update(schema.nfes).set({ status: statusNfe }).where(eq(schema.nfes.id, nfeId));

    return c.json({ devolucao: dev, estornosRealizados }, 200);
  })

  // Detalhe de uma devolução
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [dev] = await db.select().from(schema.devolucoes).where(eq(schema.devolucoes.id, id));
    if (!dev) return c.json({ message: "Não encontrada" }, 404);
    const itens = await db.select().from(schema.devolucaoItens)
      .where(eq(schema.devolucaoItens.devolucaoId, id));
    return c.json({ devolucao: dev, itens }, 200);
  });
