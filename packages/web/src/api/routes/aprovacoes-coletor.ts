import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const aprovacoesColetorRoutes = new Hono()
  .use(requireAuth)

  // ─── Listar aprovações pendentes (supervisor/admin) ───────────────────────
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const status = c.req.query("status") ?? "pendente";
    const conds = [eq(schema.aprovacoesColetor.status, status)] as any[];
    if (depositanteId) conds.push(eq(schema.aprovacoesColetor.depositanteId, depositanteId));
    const rows = await db.select().from(schema.aprovacoesColetor)
      .where(and(...conds))
      .orderBy(desc(schema.aprovacoesColetor.createdAt))
      .limit(200);
    return c.json({ aprovacoes: rows }, 200);
  })

  // ─── Contador de pendências (para badge no gestor) ────────────────────────
  .get("/pendentes/count", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const conds = [eq(schema.aprovacoesColetor.status, "pendente")] as any[];
    if (depositanteId) conds.push(eq(schema.aprovacoesColetor.depositanteId, depositanteId));
    const rows = await db.select().from(schema.aprovacoesColetor).where(and(...conds));
    return c.json({ count: rows.length }, 200);
  })

  // ─── Criar solicitação de aprovação (vinda do coletor) ────────────────────
  // O coletor executa ajuste/movimentação → cria registro PENDENTE aqui
  .post("/", async (c) => {
    const body = await c.req.json();
    const {
      depositanteId, tarefaId, tipo,
      produtoId, produtoCodigo, produtoDescricao,
      quantidadeAnterior, quantidadeNova, ajusteTipo,
      posicaoOrigemId, posicaoOrigem, posicaoDestinoId, posicaoDestino, quantidadeMovimentada,
      motivo, solicitanteId, solicitanteNome,
    } = body;

    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);
    if (!["ajuste_estoque", "movimentacao_posicao"].includes(tipo)) {
      return c.json({ message: "tipo inválido" }, 400);
    }
    if (!solicitanteId) return c.json({ message: "solicitanteId obrigatório" }, 400);

    const [aprovacao] = await db.insert(schema.aprovacoesColetor).values({
      depositanteId,
      tarefaId: tarefaId ?? null,
      tipo,
      produtoId: produtoId ?? null,
      produtoCodigo: produtoCodigo ?? null,
      produtoDescricao: produtoDescricao ?? null,
      quantidadeAnterior: quantidadeAnterior ?? null,
      quantidadeNova: quantidadeNova ?? null,
      ajusteTipo: ajusteTipo ?? null,
      posicaoOrigemId: posicaoOrigemId ?? null,
      posicaoOrigem: posicaoOrigem ?? null,
      posicaoDestinoId: posicaoDestinoId ?? null,
      posicaoDestino: posicaoDestino ?? null,
      quantidadeMovimentada: quantidadeMovimentada ?? null,
      motivo: motivo ?? null,
      status: "pendente",
      solicitanteId,
      solicitanteNome: solicitanteNome ?? null,
    }).returning();

    // Atualiza tarefa vinculada para aguardando_aprovacao
    if (tarefaId) {
      await db.update(schema.tarefasColetor)
        .set({ status: "aguardando_aprovacao", updatedAt: new Date() })
        .where(eq(schema.tarefasColetor.id, tarefaId));
    }

    return c.json({ aprovacao }, 201);
  })

  // ─── APROVAR (supervisor/admin) — aplica a movimentação real ──────────────
  .post("/:id/aprovar", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}));
    const { aprovadorId, aprovadorNome } = body as any;

    const [aprov] = await db.select().from(schema.aprovacoesColetor)
      .where(eq(schema.aprovacoesColetor.id, id));
    if (!aprov) return c.json({ message: "Aprovação não encontrada" }, 404);
    if (aprov.status !== "pendente") return c.json({ message: "Já decidida" }, 409);

    // ─── Aplicar AJUSTE DE ESTOQUE ──────────────────────────────────────────
    if (aprov.tipo === "ajuste_estoque" && aprov.produtoId) {
      const [produto] = await db.select().from(schema.produtos)
        .where(eq(schema.produtos.id, aprov.produtoId));
      if (produto) {
        const anterior = produto.estoqueAtual ?? 0;
        const novo = aprov.quantidadeNova ?? anterior;
        await db.update(schema.produtos)
          .set({ estoqueAtual: novo, updatedAt: new Date() })
          .where(eq(schema.produtos.id, aprov.produtoId));
        await db.insert(schema.movimentacoes).values({
          depositanteId: aprov.depositanteId,
          produtoId: aprov.produtoId,
          tipo: (aprov.ajusteTipo === "negativo") ? "ajuste_negativo" : "ajuste_positivo",
          quantidade: Math.abs(novo - anterior),
          quantidadeAnterior: anterior,
          quantidadePos: novo,
          motivo: aprov.motivo ?? "Ajuste via coletor RF (aprovado)",
          userId: aprovadorId ?? aprov.solicitanteId,
        });
      }
    }

    // ─── Aplicar MOVIMENTAÇÃO ENTRE POSIÇÕES ────────────────────────────────
    if (aprov.tipo === "movimentacao_posicao") {
      const qtd = aprov.quantidadeMovimentada ?? 0;
      if (aprov.posicaoOrigemId) {
        const [orig] = await db.select().from(schema.posicoes)
          .where(eq(schema.posicoes.id, aprov.posicaoOrigemId));
        if (orig) {
          await db.update(schema.posicoes)
            .set({ quantidade: (orig.quantidade ?? 0) - qtd })
            .where(eq(schema.posicoes.id, aprov.posicaoOrigemId));
        }
      }
      if (aprov.posicaoDestinoId) {
        const [dest] = await db.select().from(schema.posicoes)
          .where(eq(schema.posicoes.id, aprov.posicaoDestinoId));
        if (dest) {
          await db.update(schema.posicoes)
            .set({ quantidade: (dest.quantidade ?? 0) + qtd })
            .where(eq(schema.posicoes.id, aprov.posicaoDestinoId));
        }
      }
      if (aprov.produtoId) {
        await db.insert(schema.movimentacoes).values({
          depositanteId: aprov.depositanteId,
          produtoId: aprov.produtoId,
          tipo: "transferencia",
          quantidade: qtd,
          posicaoId: aprov.posicaoDestinoId ?? null,
          motivo: `Transferência ${aprov.posicaoOrigem ?? "?"} → ${aprov.posicaoDestino ?? "?"} (aprovada)`,
          userId: aprovadorId ?? aprov.solicitanteId,
        });
      }
    }

    const [updated] = await db.update(schema.aprovacoesColetor)
      .set({
        status: "aprovada",
        aprovadorId: aprovadorId ?? null,
        aprovadorNome: aprovadorNome ?? null,
        decididoEm: new Date(),
      })
      .where(eq(schema.aprovacoesColetor.id, id))
      .returning();

    // Conclui tarefa vinculada
    if (aprov.tarefaId) {
      await db.update(schema.tarefasColetor)
        .set({ status: "concluida", concluidoEm: new Date(), updatedAt: new Date() })
        .where(eq(schema.tarefasColetor.id, aprov.tarefaId));
    }

    return c.json({ aprovacao: updated }, 200);
  })

  // ─── REJEITAR (supervisor/admin) ──────────────────────────────────────────
  .post("/:id/rejeitar", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}));
    const { aprovadorId, aprovadorNome, motivoRejeicao } = body as any;

    const [aprov] = await db.select().from(schema.aprovacoesColetor)
      .where(eq(schema.aprovacoesColetor.id, id));
    if (!aprov) return c.json({ message: "Aprovação não encontrada" }, 404);
    if (aprov.status !== "pendente") return c.json({ message: "Já decidida" }, 409);

    const [updated] = await db.update(schema.aprovacoesColetor)
      .set({
        status: "rejeitada",
        aprovadorId: aprovadorId ?? null,
        aprovadorNome: aprovadorNome ?? null,
        motivoRejeicao: motivoRejeicao ?? null,
        decididoEm: new Date(),
      })
      .where(eq(schema.aprovacoesColetor.id, id))
      .returning();

    if (aprov.tarefaId) {
      await db.update(schema.tarefasColetor)
        .set({ status: "rejeitada", updatedAt: new Date() })
        .where(eq(schema.tarefasColetor.id, aprov.tarefaId));
    }

    return c.json({ aprovacao: updated }, 200);
  });
