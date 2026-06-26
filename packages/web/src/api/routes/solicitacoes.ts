import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const solicitacoesRoutes = new Hono()
  .use(requireAuth)

  // Listar solicitações — SEM filtro por depositante: exibe todas
  // O vínculo com depositante ocorre apenas na conclusão de cada processo
  .get("/", async (c) => {
    const tipo = c.req.query("tipo"); // entrada | saida | undefined = todos
    const rows = await db.select().from(schema.solicitacoes)
      .where(tipo ? eq(schema.solicitacoes.tipo, tipo) : undefined)
      .orderBy(desc(schema.solicitacoes.createdAt))
      .limit(500);
    return c.json({ solicitacoes: rows }, 200);
  })

  // Criar solicitação
  .post("/", async (c) => {
    const body = await c.req.json();
    const { depositanteId, tipo, nfeVinculadaId, nfeChave, nfeNumero, nfeSerie, observacao, solicitante, itens, userId } = body;
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const [sol] = await db.insert(schema.solicitacoes).values({
      depositanteId,
      tipo: tipo ?? "saida",
      status: "pendente",
      nfeVinculadaId: nfeVinculadaId ?? null,
      nfeChave: nfeChave ?? null,
      nfeNumero: nfeNumero ?? null,
      nfeSerie: nfeSerie ?? null,
      observacao: observacao ?? null,
      solicitante: solicitante ?? null,
      userId,
    }).returning();

    // Inserir itens se fornecidos
    let itensInseridos: any[] = [];
    if (Array.isArray(itens) && itens.length > 0) {
      itensInseridos = await db.insert(schema.solicitacaoItens).values(
        itens.map((item: any) => ({
          solicitacaoId: sol.id,
          produtoId: item.produtoId ?? null,
          codigo: item.codigo,
          descricao: item.descricao ?? null,
          quantidade: item.quantidade ?? 0,
          quantidadeSeparada: 0,
          status: "pendente",
        }))
      ).returning();
    }

    return c.json({ solicitacao: sol, itens: itensInseridos }, 201);
  })

  // Detalhe de solicitação
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [sol] = await db.select().from(schema.solicitacoes).where(eq(schema.solicitacoes.id, id));
    if (!sol) return c.json({ message: "Não encontrada" }, 404);
    const itens = await db.select().from(schema.solicitacaoItens).where(eq(schema.solicitacaoItens.solicitacaoId, id));
    return c.json({ solicitacao: sol, itens }, 200);
  })

  // Atualizar status
  .patch("/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    const { status } = await c.req.json();
    const [updated] = await db.update(schema.solicitacoes)
      .set({ status, updatedAt: new Date() })
      .where(eq(schema.solicitacoes.id, id)).returning();
    if (!updated) return c.json({ message: "Não encontrada" }, 404);
    return c.json({ solicitacao: updated }, 200);
  })

  // Cancelar
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [updated] = await db.update(schema.solicitacoes)
      .set({ status: "cancelada", updatedAt: new Date() })
      .where(eq(schema.solicitacoes.id, id)).returning();
    if (!updated) return c.json({ message: "Não encontrada" }, 404);
    return c.json({ ok: true }, 200);
  });
