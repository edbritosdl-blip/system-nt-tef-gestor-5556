import { Hono } from "hono";
import { db, withRetry } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

// ─── Helper: extrai texto de tag XML ignorando namespace ──────────────────────
function getTagSep(xml: string, tag: string): string {
  const re = new RegExp(`<(?:[^:>]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[^:>]+:)?${tag}>`, "i");
  return (xml.match(re) || [])[1]?.trim() ?? "";
}

// ─── Parse de itens de NF-e XML ───────────────────────────────────────────────
function parseNFeItens(xmlContent: string) {
  const detRe = /<(?:[^:>]+:)?det\s[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?det>/g;
  const matches = [...xmlContent.matchAll(detRe)];
  return matches.map((m) => {
    const content = m[1];
    const codigo = getTagSep(content, "cProd");
    const descricao = getTagSep(content, "xProd");
    const eanRaw = getTagSep(content, "cEAN");
    const ean = (eanRaw && eanRaw !== "SEM GTIN" && eanRaw !== "000000000000000") ? eanRaw : null;
    const quantidade = parseFloat(getTagSep(content, "qCom") || "0");
    const unidade = getTagSep(content, "uCom") || "UN";
    const valorUnitario = parseFloat(getTagSep(content, "vUnCom") || "0");
    const valorTotal = parseFloat(getTagSep(content, "vProd") || "0");
    return { codigo, descricao, ean, quantidade, unidade, valorUnitario, valorTotal };
  });
}

export const separacoesRoutes = new Hono()
  .use(requireAuth)

  // ─── Buscar separação por nfeId ───────────────────────────────────────────────
  .get("/by-nfe/:nfeId", async (c) => {
    const nfeId = Number(c.req.param("nfeId"));
    const existentes = await db.select().from(schema.separacoes)
      .where(eq(schema.separacoes.nfeId, nfeId));
    if (existentes.length === 0) return c.json({ separacao: null }, 200);
    return c.json({ separacao: existentes[0] }, 200);
  })

  // ─── Criar (ou reutilizar) separação a partir de uma NF-e ────────────────────
  // Lê os itens do xml_content da NF, resolve produtoId pelo codigo+depositante,
  // e cria separacaoItens com produtoId populado para bipagem correta.
  .post("/from-nfe/:nfeId", async (c) => {
    const nfeId = Number(c.req.param("nfeId"));
    const body = await c.req.json().catch(() => ({})) as any;
    const userId = body.userId;

    // 1. Buscar a NF
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);
    if (!nfe.xmlContent) return c.json({ message: "XML da NF não disponível" }, 422);

    // 2. Verificar se já existe separação para esta NF
    const existentes = await db.select().from(schema.separacoes)
      .where(eq(schema.separacoes.nfeId, nfeId));

    if (existentes.length > 0) {
      // Reutilizar separação existente — retornar com itens enriquecidos
      const sep = existentes[0];
      const itens = await db.select().from(schema.separacaoItens)
        .where(eq(schema.separacaoItens.separacaoId, sep.id));
      const prodIds = itens.map(i => i.produtoId).filter((id): id is number => id !== null && id !== undefined);
      const prods = prodIds.length > 0
        ? await db.select().from(schema.produtos).where(inArray(schema.produtos.id, prodIds))
        : [];
      const itensEnriquecidos = itens.map(i => {
        const p = prods.find(p => p.id === i.produtoId);
        return { ...i, ean: p?.ean ?? null, dun: p?.dun ?? null };
      });
      return c.json({ separacao: sep, itens: itensEnriquecidos, reaproveitada: true }, 200);
    }

    // 3. Parsear itens do XML
    const itensXml = parseNFeItens(nfe.xmlContent);
    if (itensXml.length === 0) return c.json({ message: "Nenhum item encontrado no XML da NF" }, 422);

    // 4. Buscar todos os produtos do depositante para resolver produtoId
    const todosProdutos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, nfe.depositanteId), eq(schema.produtos.ativo, true)));

    // 5. Criar separação
    const [sep] = await db.insert(schema.separacoes).values({
      depositanteId: nfe.depositanteId,
      nfeId: nfe.id,
      descricao: `Separação NF ${nfe.numero ?? nfe.id}`,
      status: "aberta",
      origem: "xml_venda",
      userId: userId ?? "sistema",
    }).returning();

    // 6. Resolver produtoId e inserir itens
    const itensParaInserir = itensXml.map(item => {
      // Resolve produto: primeiro por codigo (cProd), depois por EAN se disponível
      const produto = todosProdutos.find(p =>
        (p.codigo && p.codigo.toLowerCase() === item.codigo.toLowerCase()) ||
        (item.ean && p.ean === item.ean) ||
        (item.ean && p.dun === item.ean)
      );
      return {
        separacaoId: sep.id,
        produtoId: produto?.id ?? null,
        codigo: item.codigo,
        descricao: item.descricao,
        quantidadeSolicitada: item.quantidade,
        quantidadeSeparada: 0,
        status: "pendente" as const,
      };
    });

    const itensInseridos = await db.insert(schema.separacaoItens)
      .values(itensParaInserir)
      .returning();

    // 7. Enriquecer com ean/dun para bipagem
    const prodIds2 = itensInseridos.map(i => i.produtoId).filter((id): id is number => id !== null && id !== undefined);
    const prodsEnr = prodIds2.length > 0
      ? await db.select().from(schema.produtos).where(inArray(schema.produtos.id, prodIds2))
      : [];
    const itensEnriquecidos = itensInseridos.map(i => {
      const p = prodsEnr.find(p => p.id === i.produtoId);
      return { ...i, ean: p?.ean ?? null, dun: p?.dun ?? null };
    });

    return c.json({ separacao: sep, itens: itensEnriquecidos, reaproveitada: false }, 201);
  })

  // Listar separações — SEM filtro por depositante: exibe todas
  // O vínculo com depositante ocorre apenas no checkout (conclusão)
  .get("/", async (c) => {
    const rows = await db.select().from(schema.separacoes)
      .orderBy(desc(schema.separacoes.createdAt))
      .limit(500);
    return c.json({ separacoes: rows }, 200);
  })

  // Criar pedido de separação
  .post("/", async (c) => {
    const body = await c.req.json();
    const { depositanteId, descricao, itens, userId } = body;
    if (!depositanteId || !itens?.length) return c.json({ message: "Dados inválidos" }, 400);

    const [sep] = await db.insert(schema.separacoes).values({
      depositanteId,
      descricao: descricao ?? `Separação ${new Date().toLocaleDateString("pt-BR")}`,
      status: "aberta",
      userId,
    }).returning();

    const itensInseridos = await db.insert(schema.separacaoItens).values(
      itens.map((it: any) => ({
        separacaoId: sep.id,
        produtoId: it.produtoId,
        codigo: it.codigo,
        descricao: it.descricao,
        quantidadeSolicitada: it.quantidade,
        quantidadeSeparada: 0,
        status: "pendente",
      }))
    ).returning();

    return c.json({ separacao: sep, itens: itensInseridos }, 201);
  })

  // ── FINALIZADAS: listar por período — SEM filtro obrigatório por depositante ──
  .get("/finalizadas", async (c) => {
    const { dataInicio, dataFim } = c.req.query();
    try {
      const inicio = dataInicio ? new Date(dataInicio + "T00:00:00").getTime() / 1000 : null;
      const fim = dataFim ? new Date(dataFim + "T23:59:59").getTime() / 1000 : null;

      // Buscar separações finalizadas com JOIN em nfes — todas as finalizadas
      let whereClauses = [`s.status = 'finalizada'`];
      if (inicio) whereClauses.push(`s.updated_at >= ${inicio}`);
      if (fim) whereClauses.push(`s.updated_at <= ${fim}`);

      const where = whereClauses.join(" AND ");

      const querySql = `
        SELECT
          s.id,
          s.depositante_id,
          s.descricao,
          s.status,
          s.checkout_status,
          s.total_volumes,
          s.nfe_id,
          s.nfe_numero,
          s.nfe_serie,
          s.emitente_nome,
          s.origem,
          s.user_id,
          s.created_at,
          s.updated_at,
          n.chave_acesso,
          n.destinatario_nome,
          n.destinatario_municipio,
          n.destinatario_uf,
          n.destinatario_cnpj,
          n.valor_total,
          n.tipo as nfe_tipo,
          n.cfop,
          n.direcao_cfop,
          d.razao_social as depositante_nome,
          (SELECT COUNT(*) FROM separacao_itens si WHERE si.separacao_id = s.id) as total_itens,
          (SELECT COUNT(*) FROM separacao_itens si WHERE si.separacao_id = s.id AND si.status = 'separado') as itens_separados,
          (SELECT COUNT(*) FROM etiqueta_reimpressoes er WHERE er.separacao_id = s.id) as total_reimpressoes
        FROM separacoes s
        LEFT JOIN nfes n ON n.id = s.nfe_id
        LEFT JOIN depositantes d ON d.id = s.depositante_id
        WHERE ${where}
        ORDER BY s.updated_at DESC
        LIMIT 200
      `;

      const rows = await withRetry(() => db.run(sql.raw(querySql)));

      return c.json({ separacoes: rows.rows ?? [] });
    } catch (err: any) {
      console.error("[finalizadas]", err);
      return c.json({ message: err.message ?? "Erro ao buscar finalizadas" }, 500);
    }
  })

  // Detalhe de uma separação
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, id));
    if (!sep) return c.json({ message: "Não encontrada" }, 404);
    const itens = await db.select().from(schema.separacaoItens).where(eq(schema.separacaoItens.separacaoId, id));
    return c.json({ separacao: sep, itens }, 200);
  })

  // Bipar/confirmar item separado
  .post("/:id/bipar", async (c) => {
    const sepId = Number(c.req.param("id"));
    const { codigo, quantidade } = await c.req.json();
    const codigoNorm = String(codigo ?? "").trim();

    // Busca itens da separação
    const itens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));

    // 1) Tenta match direto pelo código do item
    let item = itens.find(i => i.codigo === codigoNorm);

    // 2) Se não achou, tenta pelo EAN/DUN na tabela de produtos (usuário bipou o EAN)
    if (!item) {
      const prodIds = itens.map(i => i.produtoId).filter(Boolean) as number[];
      if (prodIds.length > 0) {
        const prods = await db.select().from(schema.produtos)
          .where(eq(schema.produtos.ativo, true));
        // Filtra apenas produtos que estão nesta separação
        const prodsNaSep = prods.filter(p => prodIds.includes(p.id));
        const prodMatch = prodsNaSep.find(p =>
          p.ean === codigoNorm ||
          p.dun === codigoNorm ||
          p.codigo === codigoNorm ||
          p.codigo?.toLowerCase() === codigoNorm.toLowerCase()
        );
        if (prodMatch) {
          item = itens.find(i => i.produtoId === prodMatch.id);
        }
      }
    }

    if (!item) return c.json({ message: `Produto '${codigoNorm}' não está nesta separação` }, 404);

    const qtdSeparada = (item.quantidadeSeparada ?? 0) + (quantidade ?? 1);
    const status = qtdSeparada >= (item.quantidadeSolicitada ?? 0) ? "ok" : "parcial";

    const [updated] = await db.update(schema.separacaoItens)
      .set({ quantidadeSeparada: qtdSeparada, status })
      .where(eq(schema.separacaoItens.id, item.id))
      .returning();

    // Verifica se todos os itens estão concluídos
    const todosItens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));
    const todosOk = todosItens.every(i => i.status === "ok" || i.status === "excesso");
    if (todosOk) {
      await db.update(schema.separacoes).set({ status: "concluida" }).where(eq(schema.separacoes.id, sepId));
    }

    return c.json({ item: updated, todosConcluidos: todosOk }, 200);
  })

  // Empenhar estoque: reserva ao iniciar separação
  .post("/:id/empenhar", async (c) => {
    const sepId = Number(c.req.param("id"));
    const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, sepId));
    if (!sep) return c.json({ message: "Separação não encontrada" }, 404);

    const itens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));

    const erros: string[] = [];
    for (const item of itens) {
      if (!item.produtoId || !item.quantidadeSolicitada) continue;
      const [produto] = await db.select().from(schema.produtos)
        .where(eq(schema.produtos.id, item.produtoId));
      if (!produto) continue;

      const saldoDisponivel = (produto.estoqueAtual ?? 0) - (produto.estoqueEmpenhado ?? 0);
      if (saldoDisponivel < item.quantidadeSolicitada) {
        erros.push(`${item.codigo}: saldo disponível ${saldoDisponivel} < solicitado ${item.quantidadeSolicitada}`);
      } else {
        await db.update(schema.produtos)
          .set({ estoqueEmpenhado: (produto.estoqueEmpenhado ?? 0) + item.quantidadeSolicitada })
          .where(eq(schema.produtos.id, item.produtoId));
      }
    }

    await db.update(schema.separacoes)
      .set({ status: "aberta", updatedAt: new Date() })
      .where(eq(schema.separacoes.id, sepId));

    return c.json({ success: true, erros }, erros.length > 0 ? 206 : 200);
  })

  // Confirmar separação manual (bipagem/digitação de barcode)
  .post("/:id/confirmar-manual", async (c) => {
    const sepId = Number(c.req.param("id"));
    const { itensConfirmados, userId } = await c.req.json();
    // itensConfirmados: Array<{ codigo: string; quantidadeConfirmada: number }>

    const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, sepId));
    if (!sep) return c.json({ message: "Separação não encontrada" }, 404);

    const itens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));

    // Pré-carregar produtos para resolução por EAN/DUN
    const prodIds2 = itens.map(i => i.produtoId).filter((id): id is number => id !== null && id !== undefined);
    const prodsConf = prodIds2.length > 0
      ? await db.select().from(schema.produtos).where(inArray(schema.produtos.id, prodIds2))
      : [];

    const resultado: any[] = [];
    for (const conf of (itensConfirmados ?? [])) {
      // Busca direta pelo código do item
      let item = itens.find(i => i.codigo === conf.codigo);

      // Fallback: resolver pelo EAN ou DUN do produto associado
      if (!item) {
        const prodPorEan = prodsConf.find(p =>
          (p.ean && p.ean === conf.codigo) ||
          (p.dun && p.dun === conf.codigo) ||
          (p.codigo && p.codigo.toLowerCase() === conf.codigo.toLowerCase())
        );
        if (prodPorEan) {
          item = itens.find(i => i.produtoId === prodPorEan.id);
        }
      }

      if (!item) { resultado.push({ codigo: conf.codigo, status: "nao_encontrado" }); continue; }

      const qtdSeparada = conf.quantidadeConfirmada ?? 1;
      const novoStatus = qtdSeparada >= (item.quantidadeSolicitada ?? 0) ? "ok"
        : qtdSeparada > 0 ? "parcial" : "pendente";

      await db.update(schema.separacaoItens)
        .set({ quantidadeSeparada: qtdSeparada, status: novoStatus })
        .where(eq(schema.separacaoItens.id, item.id));

      resultado.push({ codigo: conf.codigo, status: novoStatus, qtdSeparada });
    }

    // Verifica conclusão
    const todosItens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));
    const todosOk = todosItens.every(i => i.status === "ok" || i.status === "excesso");
    if (todosOk) {
      await db.update(schema.separacoes)
        .set({ status: "concluida", updatedAt: new Date() })
        .where(eq(schema.separacoes.id, sepId));
    }

    return c.json({ success: true, resultado, concluida: todosOk }, 200);
  })

  // Relatório de separação para impressão
  .get("/:id/relatorio", async (c) => {
    const sepId = Number(c.req.param("id"));
    const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, sepId));
    if (!sep) return c.json({ message: "Não encontrada" }, 404);
    const itens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));

    // Enriquecer itens com ean/dun do produto para bipagem no frontend
    const prodIds = itens.map(i => i.produtoId).filter((id): id is number => id !== null && id !== undefined);
    const prods = prodIds.length > 0
      ? await db.select().from(schema.produtos).where(inArray(schema.produtos.id, prodIds))
      : [];
    const itensEnriquecidos = itens.map(i => {
      const p = prods.find(p => p.id === i.produtoId);
      return { ...i, ean: p?.ean ?? null, dun: p?.dun ?? null };
    });

    return c.json({ separacao: sep, itens: itensEnriquecidos, geradoEm: new Date().toISOString() }, 200);
  })

  // Checkout: finalizar separação e gerar movimentação de saída
  .post("/:id/checkout", async (c) => {
    const sepId = Number(c.req.param("id"));
    const { userId, modo, totalVolumes } = await c.req.json();
    // modo: "manual" | "coletorRF"

    const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, sepId));
    if (!sep) return c.json({ message: "Separação não encontrada" }, 404);
    if (sep.status === "finalizada") return c.json({ message: "Já finalizada" }, 409);

    // ─── ENVIAR AO COLETOR RF ───────────────────────────────────────────────
    // Em vez de finalizar no gestor, cria uma tarefa na fila do Coletor RF.
    // O operador faz a separação por bipagem no coletor; ao concluir, o
    // checkout definitivo pode ser realizado pelo coletor/gestor.
    if (modo === "coletorRF") {
      // Evita duplicar tarefa para a mesma separação
      const existente = await db.select().from(schema.tarefasColetor)
        .where(and(
          eq(schema.tarefasColetor.referenciaId, sepId),
          eq(schema.tarefasColetor.referenciaTipo, "separacao"),
          inArray(schema.tarefasColetor.status, ["pendente", "em_execucao", "aguardando_aprovacao"]),
        )).limit(1);

      if (existente.length === 0) {
        await db.insert(schema.tarefasColetor).values({
          depositanteId: sep.depositanteId,
          tipo: "separacao",
          referenciaId: sepId,
          referenciaTipo: "separacao",
          titulo: `Separação #${sepId}`,
          descricao: "Enviada ao Coletor RF pelo gestor",
          prioridade: 1,
          modoEnvio: "indicacao",
          status: "pendente",
          origem: "gestor",
          enviadoPor: userId ?? null,
        });
      }

      await db.update(schema.separacoes)
        .set({ checkoutStatus: "coletorRF", updatedAt: new Date() })
        .where(eq(schema.separacoes.id, sepId));

      return c.json({ success: true, sepId, modo: "coletorRF", enviadoColetor: true, jaEnviado: existente.length > 0 }, 200);
    }

    const itens = await db.select().from(schema.separacaoItens)
      .where(eq(schema.separacaoItens.separacaoId, sepId));

    for (const item of itens) {
      if (!item.produtoId || !item.quantidadeSeparada) continue;
      const [produto] = await db.select().from(schema.produtos)
        .where(eq(schema.produtos.id, item.produtoId));
      if (!produto) continue;

      const anterior = produto.estoqueAtual ?? 0;
      const delta = item.quantidadeSeparada;
      const novo = Math.max(0, anterior - delta);
      // Libera empenho + baixa definitiva
      const empenhado = Math.max(0, (produto.estoqueEmpenhado ?? 0) - item.quantidadeSolicitada);

      await db.update(schema.produtos)
        .set({ estoqueAtual: novo, estoqueEmpenhado: empenhado, updatedAt: new Date() })
        .where(eq(schema.produtos.id, item.produtoId));

      await db.insert(schema.movimentacoes).values({
        depositanteId: sep.depositanteId,
        produtoId: item.produtoId,
        tipo: "saida",
        quantidade: delta,
        quantidadeAnterior: anterior,
        quantidadePos: novo,
        motivo: `Checkout Separação #${sepId} (${modo ?? "manual"})`,
        userId,
      });
    }

    await db.update(schema.separacoes)
      .set({
        status: "finalizada",
        checkoutStatus: modo ?? "manual",
        totalVolumes: totalVolumes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(schema.separacoes.id, sepId));

    // Atualiza status da NF para 'finalizada' → sai da aba Pendentes
    if (sep.nfeId) {
      await db.update(schema.nfes)
        .set({ status: "finalizada" })
        .where(eq(schema.nfes.id, sep.nfeId));
    }

    return c.json({ success: true, sepId, modo: modo ?? "manual", totalVolumes: totalVolumes ?? null }, 200);
  })

  // ── REIMPRESSÃO: registrar nova impressão de etiqueta ────────────────────────
  .post("/:id/reimprimir-etiqueta", async (c) => {
    const sepId = Number(c.req.param("id"));
    try {
      const { userId, totalVolumes } = await c.req.json();
      if (!userId || !totalVolumes) return c.json({ message: "userId e totalVolumes obrigatórios" }, 400);

      const [sep] = await db.select().from(schema.separacoes).where(eq(schema.separacoes.id, sepId));
      if (!sep) return c.json({ message: "Separação não encontrada" }, 404);

      // Registrar reimpressão
      await db.run(sql.raw(`
        INSERT INTO etiqueta_reimpressoes (separacao_id, nfe_id, user_id, total_volumes, created_at)
        VALUES (${sepId}, ${sep.nfeId ?? "NULL"}, '${userId.replace(/'/g, "''")}', ${Number(totalVolumes)}, ${Math.floor(Date.now() / 1000)})
      `));

      // Buscar total de reimpressões atualizado
      const result = await db.run(sql.raw(`
        SELECT COUNT(*) as total FROM etiqueta_reimpressoes WHERE separacao_id = ${sepId}
      `));
      const totalReimpressoes = result.rows[0]?.[0] ?? 0;

      return c.json({ success: true, totalReimpressoes });
    } catch (err: any) {
      console.error("[reimprimir-etiqueta]", err);
      return c.json({ message: err.message ?? "Erro ao registrar reimpressão" }, 500);
    }
  })

  // ── REIMPRESSÕES: histórico de reimpressões de uma separação ─────────────────
  .get("/:id/reimpressoes", async (c) => {
    const sepId = Number(c.req.param("id"));
    try {
      const result = await db.run(sql.raw(`
        SELECT er.id, er.total_volumes, er.created_at, er.user_id
        FROM etiqueta_reimpressoes er
        WHERE er.separacao_id = ${sepId}
        ORDER BY er.created_at DESC
      `));
      return c.json({ reimpressoes: result.rows ?? [] });
    } catch (err: any) {
      return c.json({ message: err.message }, 500);
    }
  });
