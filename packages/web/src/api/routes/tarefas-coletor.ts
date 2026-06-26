import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, or, inArray, isNull } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

// ─── Helper: perfil do usuário logado ─────────────────────────────────────────
async function getPerfil(userId: string): Promise<string | null> {
  const [p] = await db.select().from(schema.userProfiles)
    .where(eq(schema.userProfiles.userId, userId)).limit(1);
  return (p as any)?.role ?? null;
}

export const tarefasColetorRoutes = new Hono()
  .use(requireAuth)

  // ─── Listar tarefas atribuídas ao operador logado ─────────────────────────
  // Filtra por: indicação direta (operadorId), perfil (tipo_usuario) ou onda
  .get("/minhas", async (c) => {
    const user = c.get("user" as never) as any;
    const userId = user?.id ?? c.req.query("userId") ?? "";
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const perfil = await getPerfil(userId);

    const conds = [] as any[];
    if (depositanteId) conds.push(eq(schema.tarefasColetor.depositanteId, depositanteId));

    // Tarefas pendentes/em execução destinadas a este operador
    const destino = or(
      eq(schema.tarefasColetor.operadorId, userId),
      perfil ? eq(schema.tarefasColetor.perfilDestino, perfil) : undefined,
      isNull(schema.tarefasColetor.operadorId), // tarefas de onda livres
    );
    conds.push(destino);
    conds.push(inArray(schema.tarefasColetor.status, ["pendente", "em_execucao", "aguardando_aprovacao"]));

    const rows = await db.select().from(schema.tarefasColetor)
      .where(and(...conds))
      .orderBy(desc(schema.tarefasColetor.prioridade), desc(schema.tarefasColetor.createdAt))
      .limit(200);
    return c.json({ tarefas: rows }, 200);
  })

  // ─── Listar todas as tarefas (gestão) ─────────────────────────────────────
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const status = c.req.query("status");
    const conds = [] as any[];
    if (depositanteId) conds.push(eq(schema.tarefasColetor.depositanteId, depositanteId));
    if (status) conds.push(eq(schema.tarefasColetor.status, status));
    const rows = await db.select().from(schema.tarefasColetor)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(schema.tarefasColetor.createdAt))
      .limit(300);
    return c.json({ tarefas: rows }, 200);
  })

  // ─── Detalhe de uma tarefa ────────────────────────────────────────────────
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [tarefa] = await db.select().from(schema.tarefasColetor)
      .where(eq(schema.tarefasColetor.id, id));
    if (!tarefa) return c.json({ message: "Tarefa não encontrada" }, 404);
    return c.json({ tarefa }, 200);
  })

  // ─── Criar tarefa (gestor: botão "enviar ao coletor RF") ──────────────────
  .post("/", async (c) => {
    const body = await c.req.json();
    const {
      depositanteId, tipo, referenciaId, referenciaTipo, titulo, descricao,
      prioridade, modoEnvio, onda, perfilDestino, operadorId, operadorNome, enviadoPor,
    } = body;
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);
    if (!tipo) return c.json({ message: "tipo obrigatório" }, 400);

    const [tarefa] = await db.insert(schema.tarefasColetor).values({
      depositanteId,
      tipo,
      referenciaId: referenciaId ?? null,
      referenciaTipo: referenciaTipo ?? null,
      titulo: titulo ?? null,
      descricao: descricao ?? null,
      prioridade: prioridade ?? 0,
      modoEnvio: modoEnvio ?? "indicacao",
      onda: onda ?? null,
      perfilDestino: perfilDestino ?? null,
      operadorId: operadorId ?? null,
      operadorNome: operadorNome ?? null,
      enviadoPor: enviadoPor ?? null,
      origem: "gestor",
      status: "pendente",
    }).returning();
    return c.json({ tarefa }, 201);
  })

  // ─── Operador inicia a tarefa ─────────────────────────────────────────────
  .post("/:id/iniciar", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}));
    const { operadorId, operadorNome } = body as any;
    const [tarefa] = await db.update(schema.tarefasColetor)
      .set({
        status: "em_execucao",
        operadorId: operadorId ?? undefined,
        operadorNome: operadorNome ?? undefined,
        iniciadoEm: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.tarefasColetor.id, id))
      .returning();
    if (!tarefa) return c.json({ message: "Tarefa não encontrada" }, 404);
    return c.json({ tarefa }, 200);
  })

  // ─── Operador devolve a execução ──────────────────────────────────────────
  .post("/:id/concluir", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}));
    const { payloadResultado, aguardandoAprovacao } = body as any;
    const status = aguardandoAprovacao ? "aguardando_aprovacao" : "concluida";
    const [tarefa] = await db.update(schema.tarefasColetor)
      .set({
        status,
        payloadResultado: payloadResultado ? JSON.stringify(payloadResultado) : null,
        concluidoEm: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.tarefasColetor.id, id))
      .returning();
    if (!tarefa) return c.json({ message: "Tarefa não encontrada" }, 404);
    return c.json({ tarefa }, 200);
  })

  // ─── Cancelar tarefa ──────────────────────────────────────────────────────
  .post("/:id/cancelar", async (c) => {
    const id = Number(c.req.param("id"));
    const [tarefa] = await db.update(schema.tarefasColetor)
      .set({ status: "cancelada", updatedAt: new Date() })
      .where(eq(schema.tarefasColetor.id, id))
      .returning();
    if (!tarefa) return c.json({ message: "Tarefa não encontrada" }, 404);
    return c.json({ tarefa }, 200);
  });
