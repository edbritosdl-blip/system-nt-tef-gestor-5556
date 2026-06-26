import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const checkoutRecebimentoRoutes = new Hono()
  .use(requireAuth)

  // ─── Iniciar checkout de recebimento para uma NF ──────────────────────────
  .post("/iniciar", async (c) => {
    const body = await c.req.json();
    const { nfeId, depositanteId, userId } = body;
    if (!nfeId || !depositanteId) return c.json({ message: "nfeId e depositanteId obrigatórios" }, 400);

    // Verificar se já existe checkout ativo
    const existente = await db.select().from(schema.checkoutsRecebimento)
      .where(and(
        eq(schema.checkoutsRecebimento.nfeId, nfeId),
        eq(schema.checkoutsRecebimento.depositanteId, depositanteId)
      )).limit(1);

    if (existente.length > 0 && existente[0].status !== "pendente") {
      return c.json({ checkout: existente[0], message: "Checkout já existente" }, 200);
    }

    // Buscar NF e itens
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);

    const itens = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.nfeId, nfeId));
    if (itens.length === 0) return c.json({ message: "NF sem itens" }, 400);

    // Se checkout pendente existe, retornar ele
    if (existente.length > 0) {
      const itensCheckout = await db.select().from(schema.checkoutsRecebimentoItens)
        .where(eq(schema.checkoutsRecebimentoItens.checkoutId, existente[0].id));
      return c.json({ checkout: existente[0], itens: itensCheckout }, 200);
    }

    // Criar checkout
    const [checkout] = await db.insert(schema.checkoutsRecebimento).values({
      nfeId,
      depositanteId,
      cfop: (nfe as any).cfop ?? null,
      direcaoCfop: (nfe as any).direcaoCfop ?? "entrada",
      status: "em_recebimento",
      totalItensNf: itens.length,
      totalItensRecebidos: 0,
      totalItensComDivergencia: 0,
      userId,
    }).returning();

    // Criar itens do checkout
    const itensCheckout = await db.insert(schema.checkoutsRecebimentoItens).values(
      itens.map(item => ({
        checkoutId: checkout.id,
        nfeItemId: item.id,
        produtoId: item.produtoId ?? null,
        codigo: item.codigo,
        descricao: item.descricao,
        ean: item.ean ?? null,
        quantidadeNf: item.quantidade,
        quantidadeRecebida: 0,
        quantidadeDivergente: 0,
        status: "pendente",
      }))
    ).returning();

    return c.json({ checkout, itens: itensCheckout }, 201);
  })

  // ─── Bipar item no checkout ───────────────────────────────────────────────
  .post("/:id/bipar", async (c) => {
    const checkoutId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { itemId, quantidadeRecebida } = body;

    if (!itemId) return c.json({ message: "itemId obrigatório" }, 400);
    const qtd = Number(quantidadeRecebida ?? 0);

    const [item] = await db.select().from(schema.checkoutsRecebimentoItens)
      .where(and(
        eq(schema.checkoutsRecebimentoItens.id, itemId),
        eq(schema.checkoutsRecebimentoItens.checkoutId, checkoutId)
      )).limit(1);

    if (!item) return c.json({ message: "Item não encontrado" }, 404);

    const divergente = item.quantidadeNf - qtd;
    const status = Math.abs(divergente) < 0.001 ? "ok" : "divergente";

    const [atualizado] = await db.update(schema.checkoutsRecebimentoItens)
      .set({
        quantidadeRecebida: qtd,
        quantidadeDivergente: divergente > 0 ? divergente : 0,
        status,
      })
      .where(eq(schema.checkoutsRecebimentoItens.id, itemId))
      .returning();

    // Atualizar contadores do checkout
    const todosItens = await db.select().from(schema.checkoutsRecebimentoItens)
      .where(eq(schema.checkoutsRecebimentoItens.checkoutId, checkoutId));
    const recebidos = todosItens.filter(i => i.status !== "pendente").length;
    const comDiv = todosItens.filter(i => i.status === "divergente").length;

    await db.update(schema.checkoutsRecebimento)
      .set({ totalItensRecebidos: recebidos, totalItensComDivergencia: comDiv })
      .where(eq(schema.checkoutsRecebimento.id, checkoutId));

    return c.json({ item: atualizado, recebidos, comDivergencia: comDiv }, 200);
  })

  // ─── Concluir checkout ────────────────────────────────────────────────────
  .post("/:id/concluir", async (c) => {
    const checkoutId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { userId, observacao } = body;

    const [checkout] = await db.select().from(schema.checkoutsRecebimento)
      .where(eq(schema.checkoutsRecebimento.id, checkoutId)).limit(1);
    if (!checkout) return c.json({ message: "Checkout não encontrado" }, 404);

    const itens = await db.select().from(schema.checkoutsRecebimentoItens)
      .where(eq(schema.checkoutsRecebimentoItens.checkoutId, checkoutId));

    const temDivergencia = itens.some(i => i.status === "divergente");
    const tipoRecebimento = temDivergencia ? "parcial" : "total";

    // Buscar NF
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, checkout.nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);

    // Atualizar estoque apenas com qtd recebida (não a NF completa, pois pode ter parcial)
    for (const item of itens) {
      if (!item.produtoId || (item.quantidadeRecebida ?? 0) <= 0) continue;
      const [produto] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, item.produtoId));
      if (!produto) continue;

      const anterior = produto.estoqueAtual ?? 0;
      const qtd = item.quantidadeRecebida ?? 0;
      // Sempre entrada no checkout de recebimento
      const novo = anterior + qtd;

      await db.update(schema.produtos)
        .set({ estoqueAtual: novo, updatedAt: new Date() })
        .where(eq(schema.produtos.id, item.produtoId));

      await db.insert(schema.movimentacoes).values({
        depositanteId: checkout.depositanteId,
        produtoId: item.produtoId,
        tipo: "entrada",
        quantidade: qtd,
        quantidadeAnterior: anterior,
        quantidadePos: novo,
        nfeId: checkout.nfeId,
        motivo: `Checkout recebimento #${checkoutId} — ${tipoRecebimento}`,
        userId: userId ?? "sistema",
      });
    }

    // Marcar checkout como concluído
    await db.update(schema.checkoutsRecebimento)
      .set({
        status: tipoRecebimento === "parcial" ? "parcial" : "concluido",
        tipoRecebimento,
        observacao: observacao ?? null,
        concluidoEm: new Date(),
      })
      .where(eq(schema.checkoutsRecebimento.id, checkoutId));

    // Marcar NF como processada
    await db.update(schema.nfes)
      .set({ status: "processada" })
      .where(eq(schema.nfes.id, checkout.nfeId));

    // Se parcial, criar registro de devolução automático
    let devolucao = null;
    if (temDivergencia) {
      const itensDivergentes = itens.filter(i => (i.quantidadeDivergente ?? 0) > 0);

      const [novaDevolucao] = await db.insert(schema.devolucoesRecebimento).values({
        checkoutId,
        nfeId: checkout.nfeId,
        depositanteId: checkout.depositanteId,
        cfopDevolucao: null, // admin define depois
        status: "rascunho",
        userId: userId ?? "sistema",
      }).returning();

      if (itensDivergentes.length > 0) {
        // Buscar itens NF originais para pegar valorUnitario
        const nfeItens = await db.select().from(schema.nfeItens)
          .where(eq(schema.nfeItens.nfeId, checkout.nfeId));
        const nfeItensMap = new Map(nfeItens.map(i => [i.id, i]));

        await db.insert(schema.devolucoesRecebimentoItens).values(
          itensDivergentes.map(item => ({
            devolucaoId: novaDevolucao.id,
            codigo: item.codigo,
            descricao: item.descricao,
            quantidadeNf: item.quantidadeNf,
            quantidadeRecebida: item.quantidadeRecebida ?? 0,
            quantidadeDevolucao: item.quantidadeDivergente ?? 0,
            valorUnitario: nfeItensMap.get(item.nfeItemId)?.valorUnitario ?? null,
          }))
        );
      }
      devolucao = novaDevolucao;
    }

    const [checkoutAtualizado] = await db.select().from(schema.checkoutsRecebimento)
      .where(eq(schema.checkoutsRecebimento.id, checkoutId));

    return c.json({
      checkout: checkoutAtualizado,
      tipoRecebimento,
      devolucao,
      message: temDivergencia
        ? `Recebimento parcial concluído. Devolução #${devolucao?.id} criada para itens faltantes.`
        : "Recebimento total concluído.",
    }, 200);
  })

  // ─── Detalhe do checkout ──────────────────────────────────────────────────
  .get("/:id", async (c) => {
    const checkoutId = Number(c.req.param("id"));
    const [checkout] = await db.select().from(schema.checkoutsRecebimento)
      .where(eq(schema.checkoutsRecebimento.id, checkoutId)).limit(1);
    if (!checkout) return c.json({ message: "Checkout não encontrado" }, 404);

    const itens = await db.select().from(schema.checkoutsRecebimentoItens)
      .where(eq(schema.checkoutsRecebimentoItens.checkoutId, checkoutId));

    return c.json({ checkout, itens }, 200);
  })

  // ─── Listar checkouts de uma NF ───────────────────────────────────────────
  .get("/nfe/:nfeId", async (c) => {
    const nfeId = Number(c.req.param("nfeId"));
    const rows = await db.select().from(schema.checkoutsRecebimento)
      .where(eq(schema.checkoutsRecebimento.nfeId, nfeId));
    return c.json({ checkouts: rows }, 200);
  })

  // ─── Atribuir CFOP à devolução (admin) ────────────────────────────────────
  .post("/devolucao/:devolucaoId/cfop", async (c) => {
    const devolucaoId = Number(c.req.param("devolucaoId"));
    const body = await c.req.json();
    const { cfopDevolucao } = body;
    if (!cfopDevolucao) return c.json({ message: "cfopDevolucao obrigatório" }, 400);

    const [devolucao] = await db.update(schema.devolucoesRecebimento)
      .set({ cfopDevolucao, status: "emitida" })
      .where(eq(schema.devolucoesRecebimento.id, devolucaoId))
      .returning();

    if (!devolucao) return c.json({ message: "Devolução não encontrada" }, 404);
    return c.json({ devolucao }, 200);
  })

  // ─── Detalhe da devolução com itens ──────────────────────────────────────
  .get("/devolucao/:devolucaoId", async (c) => {
    const devolucaoId = Number(c.req.param("devolucaoId"));
    const [devolucao] = await db.select().from(schema.devolucoesRecebimento)
      .where(eq(schema.devolucoesRecebimento.id, devolucaoId)).limit(1);
    if (!devolucao) return c.json({ message: "Devolução não encontrada" }, 404);

    const itens = await db.select().from(schema.devolucoesRecebimentoItens)
      .where(eq(schema.devolucoesRecebimentoItens.devolucaoId, devolucaoId));

    return c.json({ devolucao, itens }, 200);
  });
