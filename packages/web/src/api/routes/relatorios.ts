import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, gte, lte, desc, sql, asc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const relatoriosRoutes = new Hono()
  .use(requireAuth)
  // Dashboard KPIs
  .get("/dashboard", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const produtos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true)));
    const totalProdutos = produtos.length;
    const valorTotalEstoque = produtos.reduce((acc, p) => acc + ((p.estoqueAtual ?? 0) * (p.precoCompra ?? 0)), 0);
    const alertasMin = produtos.filter(p => (p.estoqueAtual ?? 0) <= (p.estoqueMinimo ?? 0)).length;
    const zerados = produtos.filter(p => (p.estoqueAtual ?? 0) === 0).length;
    const nfes = await db.select().from(schema.nfes)
      .where(and(eq(schema.nfes.depositanteId, depositanteId)))
      .orderBy(desc(schema.nfes.createdAt)).limit(50);
    const nfesPendentes = nfes.filter(n => n.status === "pendente").length;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const movToday = await db.select().from(schema.movimentacoes)
      .where(and(eq(schema.movimentacoes.depositanteId, depositanteId)));
    const movHoje = movToday.filter(m => m.createdAt && m.createdAt >= today);
    return c.json({
      totalProdutos,
      valorTotalEstoque,
      alertasMin,
      zerados,
      nfesPendentes,
      movimentacoesHoje: movHoje.length,
    }, 200);
  })
  // Valor total de estoque diário
  .get("/valor-diario", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const snapshots = await db.select().from(schema.stockSnapshots)
      .where(eq(schema.stockSnapshots.depositanteId, depositanteId))
      .orderBy(desc(schema.stockSnapshots.data))
      .limit(30);
    return c.json({ snapshots }, 200);
  })
  // Pico de estoque (maior valor no período)
  .get("/pico-estoque", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const mes = c.req.query("mes") ?? new Date().toISOString().slice(0, 7);
    const snapshots = await db.select().from(schema.stockSnapshots)
      .where(and(
        eq(schema.stockSnapshots.depositanteId, depositanteId),
        gte(schema.stockSnapshots.data, `${mes}-01`),
        lte(schema.stockSnapshots.data, `${mes}-31`)
      ));
    const pico = snapshots.reduce((max, s) => (s.valorTotalEstoque ?? 0) > (max.valorTotalEstoque ?? 0) ? s : max, snapshots[0] ?? { data: mes, valorTotalEstoque: 0, quantidadeTotalItens: 0 });
    return c.json({ pico, snapshots }, 200);
  })
  // Pico de movimentação mensal
  .get("/pico-movimentacao", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const mes = c.req.query("mes") ?? new Date().toISOString().slice(0, 7);
    const inicio = new Date(`${mes}-01T00:00:00`);
    const fim = new Date(`${mes}-31T23:59:59`);
    const movs = await db.select().from(schema.movimentacoes)
      .where(and(
        eq(schema.movimentacoes.depositanteId, depositanteId),
        gte(schema.movimentacoes.createdAt, inicio),
        lte(schema.movimentacoes.createdAt, fim)
      ));
    // Group by day
    const byDay: Record<string, { entradas: number; saidas: number; valorMovimentado: number }> = {};
    for (const m of movs) {
      const day = (m.createdAt ?? new Date()).toISOString().slice(0, 10);
      if (!byDay[day]) byDay[day] = { entradas: 0, saidas: 0, valorMovimentado: 0 };
      if (m.tipo.includes("entrada")) byDay[day].entradas += m.quantidade;
      if (m.tipo.includes("saida")) byDay[day].saidas += m.quantidade;
      byDay[day].valorMovimentado += (m.quantidade ?? 0) * (m.valorUnitario ?? 0);
    }
    const dias = Object.entries(byDay).map(([data, v]) => ({ data, ...v }));
    const pico = dias.reduce((max, d) => d.valorMovimentado > max.valorMovimentado ? d : max, dias[0] ?? { data: mes, entradas: 0, saidas: 0, valorMovimentado: 0 });
    return c.json({ pico, dias }, 200);
  })
  // Relatório valorizado detalhado
  .get("/valorizado", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataRef = c.req.query("dataRef"); // YYYY-MM-DD opcional — se informado, calcula saldo na data

    // Buscar nome do depositante
    const [depositante] = await db.select().from(schema.depositantes).where(eq(schema.depositantes.id, depositanteId));
    const depositanteNome = depositante?.nomeFantasia || depositante?.razaoSocial || "";

    const produtos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true)));

    let itens: any[];

    if (dataRef) {
      // Modo retroativo: recalcula o saldo acumulado até a data informada via movimentações
      const dataFim = new Date(`${dataRef}T23:59:59`);
      const movs = await db.select().from(schema.movimentacoes)
        .where(and(
          eq(schema.movimentacoes.depositanteId, depositanteId),
          lte(schema.movimentacoes.createdAt, dataFim)
        ));

      const saldoMap: Record<number, number> = {};
      for (const m of movs) {
        if (!saldoMap[m.produtoId]) saldoMap[m.produtoId] = 0;
        const isEntrada = m.tipo.includes("entrada") || m.tipo === "ajuste_positivo" || m.tipo === "ajuste_entrada";
        if (isEntrada) saldoMap[m.produtoId] += m.quantidade ?? 0;
        else saldoMap[m.produtoId] -= m.quantidade ?? 0;
      }

      itens = produtos.map(p => {
        const estoqueNaData = Math.max(0, saldoMap[p.id] ?? 0);
        return {
          ...p,
          depositanteNome,
          estoqueAtual: estoqueNaData, // sobrescreve com o saldo na data
          estoqueRetroativo: true,
          dataRef,
          valorEstoqueCompra: estoqueNaData * (p.precoCompra ?? 0),
          valorEstoqueVenda: estoqueNaData * (p.precoVenda ?? 0),
        };
      }).filter(i => i.estoqueAtual > 0); // só mostra produtos com saldo na data
    } else {
      // Modo atual: usa o estoqueAtual do produto (só produtos com saldo > 0)
      itens = produtos
        .filter(p => (p.estoqueAtual ?? 0) > 0)
        .map(p => ({
          ...p,
          depositanteNome,
          valorEstoqueCompra: (p.estoqueAtual ?? 0) * (p.precoCompra ?? 0),
          valorEstoqueVenda: (p.estoqueAtual ?? 0) * (p.precoVenda ?? 0),
        }));
    }

    const totalCompra = itens.reduce((a, i) => a + i.valorEstoqueCompra, 0);
    const totalVenda = itens.reduce((a, i) => a + i.valorEstoqueVenda, 0);
    return c.json({ itens, totalCompra, totalVenda, depositanteNome, dataRef: dataRef ?? null }, 200);
  })
  // ─── Kardex ───────────────────────────────────────────────────────────────
  // Sintético: saldo abertura, total entradas, total saídas, saldo final por produto
  // Analítico: todos os lançamentos individuais por produto no período
  .get("/kardex", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");    // YYYY-MM-DD
    const dataFim = c.req.query("dataFim");          // YYYY-MM-DD
    const modo = (c.req.query("modo") ?? "analitico") as "sintetico" | "analitico";
    const produtoId = c.req.query("produtoId");      // opcional — filtra 1 produto
    const categoria = c.req.query("categoria");      // opcional

    if (!depositanteId || !dataInicio || !dataFim) {
      return c.json({ message: "depositanteId, dataInicio e dataFim são obrigatórios" }, 400);
    }

    const inicio = new Date(`${dataInicio}T00:00:00`);
    const fim = new Date(`${dataFim}T23:59:59`);

    // Busca depositante
    const [dep] = await db.select().from(schema.depositantes)
      .where(eq(schema.depositantes.id, depositanteId));
    const depositanteNome = dep?.nomeFantasia || dep?.razaoSocial || `Depositante #${depositanteId}`;

    // Busca produtos ativos do depositante
    const produtosQuery = await db.select().from(schema.produtos)
      .where(
        and(
          eq(schema.produtos.depositanteId, depositanteId),
          eq(schema.produtos.ativo, true),
          ...(produtoId ? [eq(schema.produtos.id, Number(produtoId))] : []),
          ...(categoria ? [eq(schema.produtos.categoria, categoria)] : [])
        )
      );

    // Busca TODAS as movimentações do depositante até o fim do período (para calcular saldo de abertura)
    const todasMovs = await db.select({
      id: schema.movimentacoes.id,
      produtoId: schema.movimentacoes.produtoId,
      tipo: schema.movimentacoes.tipo,
      quantidade: schema.movimentacoes.quantidade,
      quantidadeAnterior: schema.movimentacoes.quantidadeAnterior,
      quantidadePos: schema.movimentacoes.quantidadePos,
      valorUnitario: schema.movimentacoes.valorUnitario,
      nfeId: schema.movimentacoes.nfeId,
      motivo: schema.movimentacoes.motivo,
      userId: schema.movimentacoes.userId,
      createdAt: schema.movimentacoes.createdAt,
      nfeNumero: schema.nfes.numero,
      nfeTipo: schema.nfes.tipo,
    })
      .from(schema.movimentacoes)
      .leftJoin(schema.nfes, eq(schema.movimentacoes.nfeId, schema.nfes.id))
      .where(
        and(
          eq(schema.movimentacoes.depositanteId, depositanteId),
          lte(schema.movimentacoes.createdAt, fim),
          ...(produtoId ? [eq(schema.movimentacoes.produtoId, Number(produtoId))] : [])
        )
      )
      .orderBy(asc(schema.movimentacoes.createdAt));

    // Movimentações APENAS no período
    const movsNoPeriodo = todasMovs.filter(m =>
      m.createdAt && m.createdAt >= inicio && m.createdAt <= fim
    );

    // Movimentações ANTES do período (para calcular saldo abertura)
    const movsAntes = todasMovs.filter(m =>
      m.createdAt && m.createdAt < inicio
    );

    // Mapa: produtoId → saldo antes do período (abertura)
    const saldoAbertura: Record<number, number> = {};
    for (const p of produtosQuery) {
      saldoAbertura[p.id] = p.estoqueAtual ?? 0; // começa com estoque atual
    }
    // Desconta movimentações do período para chegar no saldo de abertura
    for (const m of movsNoPeriodo) {
      if (!saldoAbertura[m.produtoId]) continue;
      if (m.tipo.includes("entrada") || m.tipo === "ajuste_positivo" || m.tipo === "ajuste_entrada") {
        saldoAbertura[m.produtoId] -= m.quantidade;
      } else if (m.tipo.includes("saida") || m.tipo === "ajuste_negativo") {
        saldoAbertura[m.produtoId] += m.quantidade;
      }
    }

    if (modo === "sintetico") {
      // ── SINTÉTICO: 1 linha por produto ──────────────────────────────────
      const linhas = produtosQuery.map(p => {
        const movsProd = movsNoPeriodo.filter(m => m.produtoId === p.id);
        let qtdEntradas = 0, qtdSaidas = 0, vlrEntradas = 0, vlrSaidas = 0;
        for (const m of movsProd) {
          const vlr = (m.quantidade ?? 0) * (m.valorUnitario ?? 0);
          if (m.tipo.includes("entrada") || m.tipo === "ajuste_positivo" || m.tipo === "ajuste_entrada") {
            qtdEntradas += m.quantidade ?? 0;
            vlrEntradas += vlr;
          } else {
            qtdSaidas += m.quantidade ?? 0;
            vlrSaidas += vlr;
          }
        }
        const saldoInicial = saldoAbertura[p.id] ?? 0;
        const saldoFinal = saldoInicial + qtdEntradas - qtdSaidas;
        const vlrSaldoInicial = saldoInicial * (p.precoCompra ?? 0);
        const vlrSaldoFinal = saldoFinal * (p.precoCompra ?? 0);

        return {
          produtoId: p.id,
          codigo: p.codigo,
          descricao: p.descricao,
          ean: p.ean,
          unidade: p.unidade,
          categoria: p.categoria,
          precoCompra: p.precoCompra,
          saldoInicial,
          vlrSaldoInicial,
          qtdEntradas,
          vlrEntradas,
          qtdSaidas,
          vlrSaidas,
          saldoFinal,
          vlrSaldoFinal,
          totalLancamentos: movsProd.length,
        };
      }).filter(l => l.totalLancamentos > 0 || l.saldoFinal > 0);

      const totais = linhas.reduce((acc, l) => ({
        saldoInicial: acc.saldoInicial + l.vlrSaldoInicial,
        entradas: acc.entradas + l.vlrEntradas,
        saidas: acc.saidas + l.vlrSaidas,
        saldoFinal: acc.saldoFinal + l.vlrSaldoFinal,
      }), { saldoInicial: 0, entradas: 0, saidas: 0, saldoFinal: 0 });

      return c.json({ modo, depositanteNome, dataInicio, dataFim, linhas, totais }, 200);

    } else {
      // ── ANALÍTICO: 1 linha por lançamento (agrupado por produto) ────────
      const grupos = produtosQuery.map(p => {
        const movsProd = movsNoPeriodo.filter(m => m.produtoId === p.id);
        const saldoInicial = saldoAbertura[p.id] ?? 0;
        let saldoCorrido = saldoInicial;

        const lancamentos = movsProd.map(m => {
          const isEntrada = m.tipo.includes("entrada") || m.tipo === "ajuste_positivo" || m.tipo === "ajuste_entrada";
          const qtdEntrada = isEntrada ? (m.quantidade ?? 0) : 0;
          const qtdSaida = isEntrada ? 0 : (m.quantidade ?? 0);
          saldoCorrido = saldoCorrido + qtdEntrada - qtdSaida;
          const valorLancamento = (m.quantidade ?? 0) * (m.valorUnitario ?? 0);

          return {
            id: m.id,
            data: m.createdAt?.toISOString().slice(0, 10) ?? "",
            hora: m.createdAt?.toISOString().slice(11, 16) ?? "",
            tipo: m.tipo,
            descricaoTipo: isEntrada ? "Entrada" : "Saída",
            qtdEntrada,
            qtdSaida,
            saldoCorrido,
            valorUnitario: m.valorUnitario ?? 0,
            valorLancamento,
            nfeNumero: m.nfeNumero ?? null,
            nfeTipo: m.nfeTipo ?? null,
            motivo: m.motivo ?? null,
            userId: m.userId ?? null,
          };
        });

        const saldoFinal = saldoCorrido;
        const vlrSaldoInicial = saldoInicial * (p.precoCompra ?? 0);
        const vlrSaldoFinal = saldoFinal * (p.precoCompra ?? 0);

        return {
          produtoId: p.id,
          codigo: p.codigo,
          descricao: p.descricao,
          ean: p.ean,
          unidade: p.unidade,
          categoria: p.categoria,
          precoCompra: p.precoCompra,
          saldoInicial,
          vlrSaldoInicial,
          saldoFinal,
          vlrSaldoFinal,
          lancamentos,
        };
      }).filter(g => g.lancamentos.length > 0 || g.saldoFinal > 0);

      return c.json({ modo, depositanteNome, dataInicio, dataFim, grupos }, 200);
    }
  })

  // ─── Relatório de Entradas de Mercadorias ─────────────────────────────────
  .get("/entradas", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(0);
    const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : new Date();

    const rows = await db.select({
      id: schema.movimentacoes.id,
      produtoId: schema.movimentacoes.produtoId,
      tipo: schema.movimentacoes.tipo,
      quantidade: schema.movimentacoes.quantidade,
      valorUnitario: schema.movimentacoes.valorUnitario,
      nfeId: schema.movimentacoes.nfeId,
      motivo: schema.movimentacoes.motivo,
      observacao: schema.movimentacoes.observacao,
      createdAt: schema.movimentacoes.createdAt,
      produtoCodigo: schema.produtos.codigo,
      produtoDescricao: schema.produtos.descricao,
      produtoUnidade: schema.produtos.unidade,
      produtoCategoria: schema.produtos.categoria,
      nfeNumero: schema.nfes.numero,
      nfeTipo: schema.nfes.tipo,
      nfeEmitente: schema.nfes.emitenteNome,
    })
      .from(schema.movimentacoes)
      .leftJoin(schema.produtos, eq(schema.movimentacoes.produtoId, schema.produtos.id))
      .leftJoin(schema.nfes, eq(schema.movimentacoes.nfeId, schema.nfes.id))
      .where(and(
        eq(schema.movimentacoes.depositanteId, depositanteId),
        gte(schema.movimentacoes.createdAt, inicio),
        lte(schema.movimentacoes.createdAt, fim),
        sql`(${schema.movimentacoes.tipo} LIKE 'entrada%' OR ${schema.movimentacoes.tipo} = 'ajuste_positivo' OR ${schema.movimentacoes.tipo} = 'ajuste_entrada')`
      ))
      .orderBy(desc(schema.movimentacoes.createdAt));

    const totalQtd = rows.reduce((a, r) => a + (r.quantidade ?? 0), 0);
    const totalValor = rows.reduce((a, r) => a + (r.quantidade ?? 0) * (r.valorUnitario ?? 0), 0);
    return c.json({ rows, totalQtd, totalValor, count: rows.length }, 200);
  })

  // ─── Relatório de Entradas por Notas ──────────────────────────────────────
  .get("/entradas-por-notas", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(0);
    const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : new Date();

    const nfesLista = await db.select().from(schema.nfes)
      .where(and(
        eq(schema.nfes.depositanteId, depositanteId),
        gte(schema.nfes.createdAt, inicio),
        lte(schema.nfes.createdAt, fim),
        eq(schema.nfes.tipo, "entrada")
      ))
      .orderBy(desc(schema.nfes.createdAt));

    const resultado = await Promise.all(nfesLista.map(async (nfe) => {
      const itens = await db.select({
        id: schema.nfeItens.id,
        produtoId: schema.nfeItens.produtoId,
        quantidade: schema.nfeItens.quantidade,
        valorUnitario: schema.nfeItens.valorUnitario,
        produtoCodigo: schema.produtos.codigo,
        produtoDescricao: schema.produtos.descricao,
        produtoUnidade: schema.produtos.unidade,
      })
        .from(schema.nfeItens)
        .leftJoin(schema.produtos, eq(schema.nfeItens.produtoId, schema.produtos.id))
        .where(eq(schema.nfeItens.nfeId, nfe.id));

      const totalItens = itens.reduce((a, i) => a + (i.quantidade ?? 0), 0);
      const totalValor = itens.reduce((a, i) => a + (i.quantidade ?? 0) * (i.valorUnitario ?? 0), 0);
      return { ...nfe, itens, totalItens, totalValor, qtdLinhas: itens.length };
    }));

    const totalGeral = resultado.reduce((a, n) => a + n.totalValor, 0);
    return c.json({ notas: resultado, totalGeral, count: resultado.length }, 200);
  })

  // ─── Relatório de Estoque por Posição ─────────────────────────────────────
  .get("/estoque-por-posicao", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const posicoesRows = await db.select({
      id: schema.posicoes.id,
      rua: schema.posicoes.rua,
      coluna: schema.posicoes.coluna,
      nivel: schema.posicoes.nivel,
      endereco: schema.posicoes.endereco,
      quantidade: schema.posicoes.quantidade,
      capacidade: schema.posicoes.capacidade,
      ativo: schema.posicoes.ativo,
      produtoId: schema.posicoes.produtoId,
      produtoCodigo: schema.produtos.codigo,
      produtoDescricao: schema.produtos.descricao,
      produtoUnidade: schema.produtos.unidade,
      produtoCategoria: schema.produtos.categoria,
      precoCompra: schema.produtos.precoCompra,
    })
      .from(schema.posicoes)
      .leftJoin(schema.produtos, eq(schema.posicoes.produtoId, schema.produtos.id))
      .where(eq(schema.posicoes.depositanteId, depositanteId))
      .orderBy(asc(schema.posicoes.rua), asc(schema.posicoes.coluna), asc(schema.posicoes.nivel));

    const totalPosicoes = posicoesRows.length;
    const ocupadas = posicoesRows.filter(p => (p.quantidade ?? 0) > 0).length;
    const totalQtd = posicoesRows.reduce((a, p) => a + (p.quantidade ?? 0), 0);
    const totalValor = posicoesRows.reduce((a, p) => a + (p.quantidade ?? 0) * (p.precoCompra ?? 0), 0);
    return c.json({ posicoes: posicoesRows, totalPosicoes, ocupadas, totalQtd, totalValor }, 200);
  })

  // ─── Relatório de Extrato de Movimentação por Cliente ─────────────────────
  .get("/extrato-movimentacao-cliente", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(0);
    const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : new Date();

    const [dep] = await db.select().from(schema.depositantes).where(eq(schema.depositantes.id, depositanteId));

    // Fetch all movs for the client (including before range to compute opening balance)
    const allMovs = await db.select({
      tipo: schema.movimentacoes.tipo,
      quantidade: schema.movimentacoes.quantidade,
      createdAt: schema.movimentacoes.createdAt,
    })
      .from(schema.movimentacoes)
      .where(eq(schema.movimentacoes.depositanteId, depositanteId))
      .orderBy(asc(schema.movimentacoes.createdAt));

    // Compute saldo opening (before dataInicio)
    const isEntradaTipo = (tipo: string) => tipo.includes("entrada") || tipo === "ajuste_positivo";
    const isSaidaTipo = (tipo: string) => tipo.includes("saida") || tipo === "ajuste_negativo";

    let saldoAbertura = 0;
    for (const m of allMovs) {
      const dt = m.createdAt ? new Date(m.createdAt) : null;
      if (!dt || dt >= inicio) break;
      const qty = Number(m.quantidade ?? 0);
      if (isEntradaTipo(m.tipo)) saldoAbertura += qty;
      else if (isSaidaTipo(m.tipo)) saldoAbertura -= qty;
    }

    // Filter movs within range
    const periodMovs = allMovs.filter(m => {
      const dt = m.createdAt ? new Date(m.createdAt) : null;
      return dt && dt >= inicio && dt <= fim;
    });

    // Group by date (YYYY-MM-DD)
    const byDay = new Map<string, { entVol: number; saiVol: number }>();
    for (const m of periodMovs) {
      const dt = m.createdAt ? new Date(m.createdAt) : null;
      if (!dt) continue;
      const key = dt.toISOString().slice(0, 10);
      const qty = Number(m.quantidade ?? 0);
      if (!byDay.has(key)) byDay.set(key, { entVol: 0, saiVol: 0 });
      const d = byDay.get(key)!;
      if (isEntradaTipo(m.tipo)) d.entVol += qty;
      else if (isSaidaTipo(m.tipo)) d.saiVol += qty;
    }

    // Build daily rows with running saldo
    let saldoCurr = saldoAbertura;
    const dias = Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, d]) => {
        const saldoVolume = saldoCurr;
        const entradaVolume = d.entVol;
        const saidaVolume = d.saiVol;
        const saldoFinalVolume = saldoVolume + entradaVolume - saidaVolume;
        saldoCurr = saldoFinalVolume;

        // PesoLiq = Volume (same unit), PesoBrt = Volume * 1.01
        return {
          data: dateKey,
          saldoVolume,
          entradaVolume,
          saidaVolume,
          saldoFinalVolume,
          saldoPesoLiq: Number(saldoVolume.toFixed(3)),
          entradaPesoLiq: Number(entradaVolume.toFixed(3)),
          saidaPesoLiq: Number(saidaVolume.toFixed(3)),
          saldoFinalPesoLiq: Number(saldoFinalVolume.toFixed(3)),
          saldoPesoBrt: Number((saldoVolume * 1.01).toFixed(3)),
          entradaPesoBrt: Number((entradaVolume * 1.01).toFixed(3)),
          saidaPesoBrt: Number((saidaVolume * 1.01).toFixed(3)),
          saldoFinalPesoBrt: Number((saldoFinalVolume * 1.01).toFixed(3)),
        };
      });

    const totalEntradaVolume = dias.reduce((a, d) => a + d.entradaVolume, 0);
    const totalSaidaVolume = dias.reduce((a, d) => a + d.saidaVolume, 0);

    const depositanteInfo = {
      id: dep?.id,
      cnpj: dep?.cnpj,
      razaoSocial: dep?.razaoSocial,
      nomeFantasia: dep?.nomeFantasia,
    };

    return c.json({ depositante: depositanteInfo, dias, totalEntradaVolume, totalSaidaVolume, count: dias.length }, 200);
  })

  // ─── Relatório de Inventário Cíclico ──────────────────────────────────────
  .get("/inventario-ciclico", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(0);
    const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : new Date();

    const inventariosLista = await db.select().from(schema.inventarios)
      .where(and(
        eq(schema.inventarios.depositanteId, depositanteId),
        gte(schema.inventarios.createdAt, inicio),
        lte(schema.inventarios.createdAt, fim)
      ))
      .orderBy(desc(schema.inventarios.createdAt));

    const resultado = await Promise.all(inventariosLista.map(async (inv) => {
      const itens = await db.select({
        id: schema.inventarioItens.id,
        produtoId: schema.inventarioItens.produtoId,
        quantidadeSistema: schema.inventarioItens.quantidadeSistema,
        quantidadeContada: schema.inventarioItens.quantidadeContada,
        diferenca: schema.inventarioItens.diferenca,
        ajustado: schema.inventarioItens.ajustado,
        contadoAt: schema.inventarioItens.contadoAt,
        produtoCodigo: schema.produtos.codigo,
        produtoDescricao: schema.produtos.descricao,
        produtoUnidade: schema.produtos.unidade,
        produtoCategoria: schema.produtos.categoria,
        precoCompra: schema.produtos.precoCompra,
      })
        .from(schema.inventarioItens)
        .leftJoin(schema.produtos, eq(schema.inventarioItens.produtoId, schema.produtos.id))
        .where(eq(schema.inventarioItens.inventarioId, inv.id));

      const totalItens = itens.length;
      const contados = itens.filter(i => i.quantidadeContada !== null).length;
      const comDiferenca = itens.filter(i => (i.diferenca ?? 0) !== 0).length;
      const valorDiferenca = itens.reduce((a, i) => a + (i.diferenca ?? 0) * (i.precoCompra ?? 0), 0);

      return { ...inv, itens, totalItens, contados, comDiferenca, valorDiferenca };
    }));

    return c.json({ inventarios: resultado, count: resultado.length }, 200);
  })

  // ─── Relatório de Saídas de Mercadorias ───────────────────────────────────
  .get("/saidas", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataInicio = c.req.query("dataInicio");
    const dataFim = c.req.query("dataFim");
    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);

    const inicio = dataInicio ? new Date(`${dataInicio}T00:00:00`) : new Date(0);
    const fim = dataFim ? new Date(`${dataFim}T23:59:59`) : new Date();

    const rows = await db.select({
      id: schema.movimentacoes.id,
      produtoId: schema.movimentacoes.produtoId,
      tipo: schema.movimentacoes.tipo,
      quantidade: schema.movimentacoes.quantidade,
      valorUnitario: schema.movimentacoes.valorUnitario,
      nfeId: schema.movimentacoes.nfeId,
      nfeEmitidaId: schema.movimentacoes.nfeEmitidaId,
      motivo: schema.movimentacoes.motivo,
      observacao: schema.movimentacoes.observacao,
      createdAt: schema.movimentacoes.createdAt,
      produtoCodigo: schema.produtos.codigo,
      produtoDescricao: schema.produtos.descricao,
      produtoUnidade: schema.produtos.unidade,
      produtoCategoria: schema.produtos.categoria,
      nfeNumero: schema.nfes.numero,
      nfeTipo: schema.nfes.tipo,
    })
      .from(schema.movimentacoes)
      .leftJoin(schema.produtos, eq(schema.movimentacoes.produtoId, schema.produtos.id))
      .leftJoin(schema.nfes, eq(schema.movimentacoes.nfeId, schema.nfes.id))
      .where(and(
        eq(schema.movimentacoes.depositanteId, depositanteId),
        gte(schema.movimentacoes.createdAt, inicio),
        lte(schema.movimentacoes.createdAt, fim),
        sql`(${schema.movimentacoes.tipo} LIKE 'saida%' OR ${schema.movimentacoes.tipo} = 'ajuste_negativo')`
      ))
      .orderBy(desc(schema.movimentacoes.createdAt));

    const totalQtd = rows.reduce((a, r) => a + (r.quantidade ?? 0), 0);
    const totalValor = rows.reduce((a, r) => a + (r.quantidade ?? 0) * (r.valorUnitario ?? 0), 0);
    return c.json({ rows, totalQtd, totalValor, count: rows.length }, 200);
  })

  // ─── Relatório de Saldo na Data por Cliente ───────────────────────────────
  .get("/saldo-data-cliente", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const dataRef = c.req.query("dataRef"); // YYYY-MM-DD
    if (!depositanteId || !dataRef) return c.json({ message: "depositanteId e dataRef são obrigatórios" }, 400);

    const dataFim = new Date(`${dataRef}T23:59:59`);

    const [dep] = await db.select().from(schema.depositantes).where(eq(schema.depositantes.id, depositanteId));

    const produtos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true)));

    const movs = await db.select().from(schema.movimentacoes)
      .where(and(
        eq(schema.movimentacoes.depositanteId, depositanteId),
        lte(schema.movimentacoes.createdAt, dataFim)
      ));

    const saldoMap: Record<number, number> = {};
    for (const m of movs) {
      if (!saldoMap[m.produtoId]) saldoMap[m.produtoId] = 0;
      const isEntrada = m.tipo.includes("entrada") || m.tipo === "ajuste_positivo" || m.tipo === "ajuste_entrada";
      if (isEntrada) saldoMap[m.produtoId] += m.quantidade ?? 0;
      else saldoMap[m.produtoId] -= m.quantidade ?? 0;
    }

    const itens = produtos.map(p => ({
      produtoId: p.id,
      codigo: p.codigo,
      descricao: p.descricao,
      unidade: p.unidade,
      categoria: p.categoria,
      precoCompra: p.precoCompra,
      precoVenda: p.precoVenda,
      saldoNaData: saldoMap[p.id] ?? 0,
      valorSaldoCompra: (saldoMap[p.id] ?? 0) * (p.precoCompra ?? 0),
      valorSaldoVenda: (saldoMap[p.id] ?? 0) * (p.precoVenda ?? 0),
    })).filter(i => i.saldoNaData > 0);

    const totalQtd = itens.reduce((a, i) => a + i.saldoNaData, 0);
    const totalValorCompra = itens.reduce((a, i) => a + i.valorSaldoCompra, 0);
    const totalValorVenda = itens.reduce((a, i) => a + i.valorSaldoVenda, 0);

    const depositanteInfo = { id: dep?.id, cnpj: dep?.cnpj, razaoSocial: dep?.razaoSocial, nomeFantasia: dep?.nomeFantasia };
    return c.json({ depositante: depositanteInfo, dataRef, itens, totalQtd, totalValorCompra, totalValorVenda }, 200);
  })

  // Tirar snapshot diário (chamado pelo cron/manual)
  .post("/snapshot", async (c) => {
    const body = await c.req.json();
    const { depositanteId } = body;
    const data = new Date().toISOString().slice(0, 10);
    const produtos = await db.select().from(schema.produtos)
      .where(and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true)));
    const valorTotal = produtos.reduce((a, p) => a + (p.estoqueAtual ?? 0) * (p.precoCompra ?? 0), 0);
    const qtdTotal = produtos.reduce((a, p) => a + (p.estoqueAtual ?? 0), 0);
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const movs = await db.select().from(schema.movimentacoes)
      .where(and(
        eq(schema.movimentacoes.depositanteId, depositanteId),
        gte(schema.movimentacoes.createdAt, hoje)
      ));
    const totalEntradas = movs.filter(m => m.tipo.includes("entrada")).reduce((a, m) => a + m.quantidade, 0);
    const totalSaidas = movs.filter(m => m.tipo.includes("saida")).reduce((a, m) => a + m.quantidade, 0);
    const [snap] = await db.insert(schema.stockSnapshots).values({
      depositanteId, data, valorTotalEstoque: valorTotal, quantidadeTotalItens: qtdTotal, totalEntradas, totalSaidas
    }).returning();
    return c.json({ snapshot: snap }, 201);
  });
