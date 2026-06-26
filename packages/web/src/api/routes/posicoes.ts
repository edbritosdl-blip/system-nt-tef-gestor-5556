import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, sql, and, inArray } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const posicoesRoutes = new Hono()
  .use(requireAuth)

  // ─── IMPORTAR EXCEL — posições são globais do grupo gestor ────────────────
  .post("/importar-excel", async (c) => {
    const body = await c.req.json();
    const { posicoes } = body as { depositanteId?: number; posicoes: any[] };
    if (!Array.isArray(posicoes) || posicoes.length === 0) {
      return c.json({ message: "Dados inválidos" }, 400);
    }
    let criadas = 0;
    const erros: string[] = [];
    const duplicatas: string[] = [];
    for (const p of posicoes) {
      try {
        const rua    = String(p.rua    ?? "").trim();
        const coluna = String(p.posicao ?? p.coluna ?? "").trim();
        const nivel  = String(p.nivel  ?? "").trim();
        if (!rua || !coluna || !nivel) { erros.push(`Linha inválida: rua/posicao/nivel obrigatórios`); continue; }
        const endereco = `${rua}-${coluna.padStart(2,"0")}-${nivel.padStart(2,"0")}`;
        const existing = await db.select().from(schema.posicoes)
          .where(eq(schema.posicoes.endereco, endereco));
        if (existing.length > 0) { duplicatas.push(endereco); continue; }
        await db.insert(schema.posicoes).values({
          depositanteId: 0,   // campo legacy — 0 = posição global
          rua, coluna, nivel, endereco,
          capacidade: p.capacidade ? Number(p.capacidade) : null,
        });
        criadas++;
      } catch (e: any) {
        erros.push(String(e?.message ?? e));
      }
    }
    return c.json({ criadas, erros, duplicatas }, 200);
  })

  // ─── LISTAR — todas as posições globais + dados de ocupação ───────────────
  .get("/", async (c) => {
    const todasPosicoes = await db.select().from(schema.posicoes)
      .where(eq(schema.posicoes.ativo, true))
      .orderBy(schema.posicoes.endereco);

    if (!todasPosicoes.length) return c.json({ posicoes: [] }, 200);

    // Saldo por posição × depositante × produto via movimentações
    const saldos = await db
      .select({
        posicaoId:     schema.movimentacoes.posicaoId,
        produtoId:     schema.movimentacoes.produtoId,
        depositanteId: schema.movimentacoes.depositanteId,
        saldo: sql<number>`
          SUM(CASE
            WHEN ${schema.movimentacoes.tipo} IN ('entrada','ajuste_positivo','inventario_positivo','vinculo_posicao','ajuste_vinculo_posicao')
            THEN ${schema.movimentacoes.quantidade}
            ELSE -${schema.movimentacoes.quantidade}
          END)`.as("saldo"),
      })
      .from(schema.movimentacoes)
      .where(sql`${schema.movimentacoes.posicaoId} IS NOT NULL`)
      .groupBy(
        schema.movimentacoes.posicaoId,
        schema.movimentacoes.produtoId,
        schema.movimentacoes.depositanteId,
      );

    // Mapas de nomes
    const allDeps = await db.select({
      id: schema.depositantes.id,
      nome: sql<string>`COALESCE(${schema.depositantes.nomeFantasia}, ${schema.depositantes.razaoSocial})`,
    }).from(schema.depositantes);
    const depMap: Record<number, string> = {};
    allDeps.forEach(d => { depMap[d.id] = d.nome; });

    const allProds = await db.select({
      id: schema.produtos.id,
      descricao: schema.produtos.descricao,
      codigo: schema.produtos.codigo,
      unidade: schema.produtos.unidade,
    }).from(schema.produtos);
    const prodMap: Record<number, { descricao: string; codigo: string; unidade: string }> = {};
    allProds.forEach(p => { prodMap[p.id] = { descricao: p.descricao, codigo: p.codigo, unidade: p.unidade }; });

    // Monta mapa de ocupação por posição
    const ocupacaoMap: Record<number, Array<{
      depositanteId: number; depositanteNome: string;
      produtoId: number; produtoDescricao: string;
      produtoCodigo: string; produtoUnidade: string;
      saldo: number;
    }>> = {};

    for (const s of saldos) {
      if (!s.posicaoId || (s.saldo ?? 0) <= 0) continue;
      if (!ocupacaoMap[s.posicaoId]) ocupacaoMap[s.posicaoId] = [];
      ocupacaoMap[s.posicaoId].push({
        depositanteId:    s.depositanteId,
        depositanteNome:  depMap[s.depositanteId] ?? `Dep. #${s.depositanteId}`,
        produtoId:        s.produtoId,
        produtoDescricao: prodMap[s.produtoId]?.descricao ?? `Prod. #${s.produtoId}`,
        produtoCodigo:    prodMap[s.produtoId]?.codigo ?? "",
        produtoUnidade:   prodMap[s.produtoId]?.unidade ?? "",
        saldo: s.saldo,
      });
    }

    const result = todasPosicoes.map(pos => ({
      ...pos,
      ocupacao: ocupacaoMap[pos.id] ?? [],
      ocupada:  !!(ocupacaoMap[pos.id]?.length),
    }));

    return c.json({ posicoes: result }, 200);
  })

  // ─── CRIAR POSIÇÃO — global ───────────────────────────────────────────────
  .post("/", async (c) => {
    const body = await c.req.json();
    const coluna = body.coluna ?? body.posicao ?? "";
    const endereco = `${body.rua}-${String(coluna).padStart(2,"0")}-${String(body.nivel).padStart(2,"0")}`;
    const [row] = await db.insert(schema.posicoes).values({
      depositanteId: 0,
      rua: body.rua,
      coluna,
      nivel: body.nivel,
      endereco,
      capacidade: body.capacidade ?? null,
    }).returning();
    return c.json({ posicao: row }, 201);
  })

  // ─── EDITAR POSIÇÃO ───────────────────────────────────────────────────────
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const updateData: any = { ...body };
    if (updateData.posicao !== undefined) {
      updateData.coluna = updateData.posicao;
      delete updateData.posicao;
    }
    const [row] = await db.update(schema.posicoes).set(updateData).where(eq(schema.posicoes.id, id)).returning();
    return c.json({ posicao: row }, 200);
  })

  // ─── DELETAR (soft) ───────────────────────────────────────────────────────
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.update(schema.posicoes).set({ ativo: false }).where(eq(schema.posicoes.id, id));
    return c.json({ success: true }, 200);
  })

  // ─── AUTO-VINCULAR: liga produtos (via colunaEstoque) às posições ─────────
  // Lógica:
  //   1. Carrega todas as posições ativas
  //   2. Carrega todos os produtos de todos os depositantes com colunaEstoque preenchida
  //   3. Para cada produto, parseia a(s) posição(ões) indicada(s) — separadas por vírgula, ponto-e-vírgula ou espaço
  //   4. Busca a posição pelo número da coluna
  //   5. Verifica se já existe movimentação de vínculo para esse par (produto × posição)
  //   6. Se não existe → cria movimentação de "vinculo_posicao" com saldo=estoqueAtual
  //   7. Se já existe → atualiza saldo para estoqueAtual atual
  //   8. Ao final verifica posições que ultrapassam a capacidade → alerta
  .post("/auto-vincular", async (c) => {
    const body = await c.req.json().catch(() => ({})) as any;
    const userId = body.userId ?? "system";

    // 1. Todas as posições ativas indexadas por coluna (string)
    const todasPosicoes = await db.select().from(schema.posicoes)
      .where(eq(schema.posicoes.ativo, true));

    // Índice: coluna normalizada → posição
    const posicaoPorColuna: Record<string, typeof todasPosicoes[0]> = {};
    for (const pos of todasPosicoes) {
      // Normaliza: remove zeros à esquerda para match robusto
      const key = String(pos.coluna).replace(/^0+/, "") || "0";
      posicaoPorColuna[key] = pos;
    }

    // 2. Todos os produtos com colunaEstoque preenchida (todos os depositantes)
    const produtos = await db.select().from(schema.produtos)
      .where(sql`${schema.produtos.colunaEstoque} IS NOT NULL AND TRIM(${schema.produtos.colunaEstoque}) != ''`);

    // 3. Resultado
    const vinculados: Array<{ produtoCodigo: string; produtoDescricao: string; depositanteId: number; posicaoEndereco: string; saldo: number }> = [];
    const naoEncontrados: Array<{ produtoCodigo: string; colunaIndicada: string; depositanteId: number }> = [];
    const atualizados: Array<{ produtoCodigo: string; posicaoEndereco: string }> = [];

    for (const prod of produtos) {
      if (!prod.colunaEstoque) continue;

      // Parseia múltiplas posições: suporta vírgula, ponto-e-vírgula, pipe, espaço
      const partes = prod.colunaEstoque
        .split(/[,;|\s]+/)
        .map((s: string) => s.trim())
        .filter((s: string) => s.length > 0);

      for (const parte of partes) {
        // Normaliza zeros à esquerda
        const chave = parte.replace(/^0+/, "") || "0";
        const pos = posicaoPorColuna[chave];

        if (!pos) {
          naoEncontrados.push({
            produtoCodigo: prod.codigo,
            colunaIndicada: parte,
            depositanteId: prod.depositanteId,
          });
          continue;
        }

        const saldoAtual = prod.estoqueAtual ?? 0;

        // Verifica se já existe movimentação de vínculo para esse par
        const jaVinculado = await db.select().from(schema.movimentacoes)
          .where(
            and(
              eq(schema.movimentacoes.produtoId, prod.id),
              eq(schema.movimentacoes.posicaoId, pos.id),
              eq(schema.movimentacoes.tipo, "vinculo_posicao"),
            )
          ).limit(1);

        if (jaVinculado.length > 0) {
          // Atualiza: zera o anterior e cria novo com saldo atual
          // (mantém histórico — a leitura de saldo já soma/subtrai)
          // Insere ajuste para refletir estoque atual
          const movAnt = jaVinculado[0];
          const diffQtd = saldoAtual - (movAnt.quantidade ?? 0);
          if (Math.abs(diffQtd) > 0.001) {
            await db.insert(schema.movimentacoes).values({
              depositanteId: prod.depositanteId,
              produtoId: prod.id,
              tipo: "ajuste_vinculo_posicao",
              quantidade: Math.abs(diffQtd),
              quantidadeAnterior: movAnt.quantidade ?? 0,
              quantidadePos: saldoAtual,
              posicaoId: pos.id,
              motivo: `Auto-vinculação: ajuste de saldo posição ${pos.endereco}`,
              userId,
            });
          }
          atualizados.push({ produtoCodigo: prod.codigo, posicaoEndereco: pos.endereco });
        } else {
          // Cria vínculo novo
          await db.insert(schema.movimentacoes).values({
            depositanteId: prod.depositanteId,
            produtoId: prod.id,
            tipo: "vinculo_posicao",
            quantidade: saldoAtual,
            quantidadeAnterior: 0,
            quantidadePos: saldoAtual,
            posicaoId: pos.id,
            motivo: `Auto-vinculação automática: posição ${pos.endereco} (coluna ${parte})`,
            userId,
          });
          vinculados.push({
            produtoCodigo: prod.codigo,
            produtoDescricao: prod.descricao,
            depositanteId: prod.depositanteId,
            posicaoEndereco: pos.endereco,
            saldo: saldoAtual,
          });
        }
      }
    }

    // 4. Verificar posições que ultrapassam capacidade após vinculação
    // Re-lê saldos por posição
    const saldosPorPosicao = await db
      .select({
        posicaoId: schema.movimentacoes.posicaoId,
        totalSaldo: sql<number>`SUM(CASE
          WHEN ${schema.movimentacoes.tipo} IN ('entrada','ajuste_positivo','inventario_positivo','vinculo_posicao','ajuste_vinculo_posicao')
          THEN ${schema.movimentacoes.quantidade}
          ELSE -${schema.movimentacoes.quantidade}
        END)`.as("totalSaldo"),
      })
      .from(schema.movimentacoes)
      .where(sql`${schema.movimentacoes.posicaoId} IS NOT NULL`)
      .groupBy(schema.movimentacoes.posicaoId);

    const alertasCapacidade: Array<{ posicaoEndereco: string; ocupacao: number; capacidade: number }> = [];
    for (const s of saldosPorPosicao) {
      if (!s.posicaoId) continue;
      const pos = todasPosicoes.find(p => p.id === s.posicaoId);
      if (!pos || !pos.capacidade) continue;
      if ((s.totalSaldo ?? 0) > pos.capacidade) {
        alertasCapacidade.push({
          posicaoEndereco: pos.endereco,
          ocupacao: s.totalSaldo ?? 0,
          capacidade: pos.capacidade,
        });
      }
    }

    return c.json({
      success: true,
      totalProdutosProcessados: produtos.length,
      vinculados: vinculados.length,
      atualizados: atualizados.length,
      naoEncontrados: naoEncontrados.length,
      alertasCapacidade: alertasCapacidade.length,
      detalhes: {
        vinculados,
        atualizados,
        naoEncontrados,
        alertasCapacidade,
      },
    }, 200);
  });
