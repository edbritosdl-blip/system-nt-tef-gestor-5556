/**
 * Retorno Simbólico 3PL
 * Emite NF de retorno simbólico a partir de NF-es importadas (tela NF-e/Movimentação)
 * que passaram pelo fluxo completo: importada → separação criada → checkout finalizado
 *
 * Fluxo correto:
 *  1. Operador seleciona NF-es a retornar
 *  2. Clica em Emitir → sistema resolve automaticamente quais NF-es de remessa têm saldo
 *  3. Operador confirma (ou ajusta) no modal de confirmação
 *  4. Emissão ocorre com <refNFe> automático
 *  5. Caso de migração: operador usa "Vincular Manualmente" para NF-es que existem no mundo real mas não foram importadas
 */
import { Hono } from "hono";
import { db } from "../database";
import {
  nfes, nfeItens, separacoes, movimentacoes,
  retornosSimbolicosEmitidos, retornoSimbolicoRefs, retornoSimbolicoSequencia,
  depositantes, empresasGrupo,
} from "../database/schema";
import { eq, and, inArray, desc, sql } from "drizzle-orm";

// ─── Utilitário de sequência ──────────────────────────────────────────────────
async function getProximoNumero(
  serie = "1",
  ambiente = "homologacao",
  prefixo = "NRS"
): Promise<{ numero: string; sequenciaId: number }> {
  let [seq] = await db
    .select()
    .from(retornoSimbolicoSequencia)
    .where(
      and(
        eq(retornoSimbolicoSequencia.serie, serie),
        eq(retornoSimbolicoSequencia.ambiente, ambiente)
      )
    );

  if (!seq) {
    const [inserted] = await db
      .insert(retornoSimbolicoSequencia)
      .values({ serie, ambiente, prefixo, ultimoNumero: 0 })
      .returning();
    seq = inserted;
  }

  const proximo = seq.ultimoNumero + 1;
  await db
    .update(retornoSimbolicoSequencia)
    .set({ ultimoNumero: proximo, updatedAt: new Date() })
    .where(eq(retornoSimbolicoSequencia.id, seq.id));

  const numero = String(proximo).padStart(6, "0");
  return { numero, sequenciaId: seq.id };
}

// ─── Utilitário: calcula saldo de uma NF de entrada ──────────────────────────
async function calcularSaldoNfe(nfeId: number) {
  const movsEntrada = await db
    .select()
    .from(movimentacoes)
    .where(
      and(
        eq(movimentacoes.nfeId, nfeId),
        sql`${movimentacoes.tipo} IN ('entrada', 'ajuste_entrada', 'entrada_xml', 'entrada_manual')`
      )
    );

  const movsSaida = await db
    .select()
    .from(movimentacoes)
    .where(
      and(
        eq(movimentacoes.nfeId, nfeId),
        sql`${movimentacoes.tipo} IN ('saida', 'ajuste_saida', 'saida_xml', 'saida_manual', 'saida_separacao')`
      )
    );

  const qtdEntrada = movsEntrada.reduce((s, m) => s + (m.quantidade ?? 0), 0);
  const qtdSaida = movsSaida.reduce((s, m) => s + (m.quantidade ?? 0), 0);
  const temMovimentacoes = movsEntrada.length > 0 || movsSaida.length > 0;
  const saldo = qtdEntrada - qtdSaida;

  return { saldo, qtdEntrada, qtdSaida, temMovimentacoes };
}

// ─── Router ───────────────────────────────────────────────────────────────────
export const retornoSimbolicoRoutes = new Hono()

  // POST /api/retorno-simbolico/resolver-nf-remessa
  // Dado um conjunto de NF-es selecionadas para retorno, resolve automaticamente
  // quais NF-es de ENTRADA (remessa/guarda) possuem saldo para cobrir os produtos.
  // Cruzamento por: produtoId → ean → codigo (nessa ordem de prioridade).
  // Resultado ordenado por dataEmissao ASC (FIFO) — a mais antiga é sugerida como padrão.
  .post("/resolver-nf-remessa", async (c) => {
    try {
      const body = (await c.req.json()) as {
        nfeIds: number[];
        depositanteId?: number;
      };

      if (!body.nfeIds || body.nfeIds.length === 0) {
        return c.json({ error: "Informe os IDs das NF-es selecionadas" }, 400);
      }

      // 1. Carrega itens das NF-es selecionadas para retorno
      const itensSelecionados = await db
        .select()
        .from(nfeItens)
        .where(inArray(nfeItens.nfeId, body.nfeIds));

      // Coleta produtoIds, EANs e códigos únicos para busca cruzada
      const produtoIds = [...new Set(itensSelecionados.map(i => i.produtoId).filter(Boolean))] as number[];
      const eans = [...new Set(itensSelecionados.map(i => i.ean).filter(Boolean))] as string[];
      const codigos = [...new Set(itensSelecionados.map(i => i.codigo).filter(Boolean))] as string[];

      // 2. Busca NF-es de entrada (tipo = "entrada") do mesmo depositante
      let whereNfEntrada: any = eq(nfes.tipo, "entrada");
      if (body.depositanteId) {
        whereNfEntrada = and(eq(nfes.tipo, "entrada"), eq(nfes.depositanteId, body.depositanteId));
      }

      const nfesEntrada = await db
        .select()
        .from(nfes)
        .where(whereNfEntrada)
        .orderBy(nfes.dataEmissao); // ASC = FIFO

      // 3. Para cada NF de entrada, verifica se contém produtos em comum e calcula saldo
      const resultado: any[] = [];

      for (const nfeEntrada of nfesEntrada) {
        const itensRemessa = await db
          .select()
          .from(nfeItens)
          .where(eq(nfeItens.nfeId, nfeEntrada.id));

        if (itensRemessa.length === 0) continue;

        // Cruzamento: produto em comum?
        const produtosEmComum = itensRemessa.filter(item => {
          if (item.produtoId && produtoIds.includes(item.produtoId)) return true;
          if (item.ean && eans.includes(item.ean)) return true;
          if (item.codigo && codigos.includes(item.codigo)) return true;
          return false;
        });

        if (produtosEmComum.length === 0) continue;

        // Calcula saldo remanescente
        const { saldo, temMovimentacoes } = await calcularSaldoNfe(nfeEntrada.id);
        const qtdTotalItens = itensRemessa.reduce((s, i) => s + (i.quantidade ?? 0), 0);
        const saldoFinal = temMovimentacoes ? saldo : qtdTotalItens;

        // Só inclui se tem saldo positivo
        if (saldoFinal <= 0) continue;

        // Produtos em comum com o retorno (para exibição no modal)
        const detalhesProdutos = produtosEmComum.map(p => ({
          codigo: p.codigo,
          descricao: p.descricao,
          ean: p.ean,
          quantidade: p.quantidade,
          unidade: p.unidade,
        }));

        resultado.push({
          ...nfeEntrada,
          saldoRemanescente: saldoFinal,
          qtdItens: itensRemessa.length,
          produtosEmComum: detalhesProdutos,
          qtdProdutosEmComum: detalhesProdutos.length,
          sugeridaFifo: false, // será marcada a primeira após sort
        });
      }

      // Marca a primeira (mais antiga, FIFO) como sugerida
      if (resultado.length > 0) {
        resultado[0].sugeridaFifo = true;
      }

      return c.json({
        encontradas: resultado,
        totalEncontradas: resultado.length,
        itensSelecionadosCount: itensSelecionados.length,
      });
    } catch (err: any) {
      console.error("[retorno-simbolico] resolver-nf-remessa error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // POST /api/retorno-simbolico/vincular-remessa-manual
  // Permite ao operador informar manualmente uma NF de remessa que existe no mundo real
  // mas não foi importada no sistema (caso de migração).
  // Retorna os dados estruturados para uso imediato no fluxo de emissão (não persiste separado).
  .post("/vincular-remessa-manual", async (c) => {
    try {
      const body = (await c.req.json()) as {
        chave: string;
        numero: string;
        serie: string;
        emitenteRazao: string;
        emitenteCnpj: string;
        dataEmissao?: string;
        observacao?: string;
      };

      if (!body.chave || body.chave.length !== 44) {
        return c.json({ error: "Chave NF-e inválida — deve ter exatamente 44 dígitos numéricos" }, 400);
      }
      if (!/^\d{44}$/.test(body.chave)) {
        return c.json({ error: "Chave deve conter apenas dígitos numéricos (44 caracteres)" }, 400);
      }
      if (!body.numero || !body.emitenteRazao || !body.emitenteCnpj) {
        return c.json({ error: "Número, razão social e CNPJ do emitente são obrigatórios" }, 400);
      }

      // Verifica se já existe no banco (por chave de acesso)
      const [nfeExistente] = await db
        .select()
        .from(nfes)
        .where(eq(nfes.chaveAcesso, body.chave));

      // Retorna estrutura pronta para o frontend usar no payload de emissão
      return c.json({
        sucesso: true,
        origemManual: true,
        nfeEncontradaNoSistema: !!nfeExistente,
        nfeId: nfeExistente?.id ?? null,
        chaveAcesso: body.chave,
        numero: body.numero,
        serie: body.serie,
        emitenteNome: body.emitenteRazao,
        emitenteCnpj: body.emitenteCnpj,
        dataEmissao: body.dataEmissao ?? null,
        saldoRemanescente: null, // manual = sem cálculo automático
        qtdItens: nfeExistente ? undefined : 0,
        observacao: body.observacao ?? "Vínculo manual — NF de remessa não importada no sistema",
        aviso: nfeExistente
          ? "Esta NF já está importada no sistema. Considere usar a seleção automática."
          : null,
      });
    } catch (err: any) {
      console.error("[retorno-simbolico] vincular-remessa-manual error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // GET /api/retorno-simbolico/nfes-entrada-saldo
  // Lista NF-es de entrada com saldo (mantida para compatibilidade)
  .get("/nfes-entrada-saldo", async (c) => {
    try {
      const depositanteIdParam = c.req.query("depositanteId");

      const todasNfesEntrada = await db
        .select()
        .from(nfes)
        .where(eq(nfes.tipo, "entrada"))
        .orderBy(desc(nfes.dataEmissao));

      const resultado = [];

      for (const nfe of todasNfesEntrada) {
        if (depositanteIdParam && nfe.depositanteId !== Number(depositanteIdParam)) continue;

        const { saldo, temMovimentacoes } = await calcularSaldoNfe(nfe.id);

        const itens = await db
          .select()
          .from(nfeItens)
          .where(eq(nfeItens.nfeId, nfe.id));

        const qtdTotalItens = itens.reduce((s, i) => s + ((i as any).quantidade ?? 0), 0);
        const saldoFinal = temMovimentacoes ? saldo : qtdTotalItens;

        if (saldoFinal > 0 || (!temMovimentacoes && itens.length > 0)) {
          resultado.push({
            ...nfe,
            saldoRemanescente: saldoFinal,
            qtdItens: itens.length,
            itens,
          });
        }
      }

      return c.json(resultado);
    } catch (err: any) {
      console.error("[retorno-simbolico] nfes-entrada-saldo error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // GET /api/retorno-simbolico/nfes-elegiveis
  .get("/nfes-elegiveis", async (c) => {
    try {
      const depositanteIdParam = c.req.query("depositanteId");

      const refsExistentes = await db
        .select({ nfeId: retornoSimbolicoRefs.nfeId })
        .from(retornoSimbolicoRefs);
      const idsComRetorno = refsExistentes.map((r) => r.nfeId);

      const sepaFinalizadas = await db
        .select()
        .from(separacoes)
        .where(eq(separacoes.status, "finalizada"));

      const nfeIdsComSeparacao = [
        ...new Set(
          sepaFinalizadas
            .filter((s) => s.nfeId !== null && s.nfeId !== undefined)
            .map((s) => s.nfeId as number)
        ),
      ];

      if (nfeIdsComSeparacao.length === 0) return c.json([]);

      const nfeIdsPendentes = nfeIdsComSeparacao.filter(
        (id) => !idsComRetorno.includes(id)
      );
      if (nfeIdsPendentes.length === 0) return c.json([]);

      let whereClause: any = inArray(nfes.id, nfeIdsPendentes);
      if (depositanteIdParam) {
        whereClause = and(
          inArray(nfes.id, nfeIdsPendentes),
          eq(nfes.depositanteId, Number(depositanteIdParam))
        );
      }

      const nfesElegiveis = await db
        .select()
        .from(nfes)
        .where(whereClause)
        .orderBy(desc(nfes.dataEmissao));

      const resultado = await Promise.all(
        nfesElegiveis.map(async (nfe) => {
          const sep = sepaFinalizadas.find((s) => s.nfeId === nfe.id);
          const itens = await db
            .select()
            .from(nfeItens)
            .where(eq(nfeItens.nfeId, nfe.id));
          return { ...nfe, separacao: sep ?? null, itens };
        })
      );

      return c.json(resultado);
    } catch (err: any) {
      console.error("[retorno-simbolico] nfes-elegiveis error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // GET /api/retorno-simbolico/sequencia
  .get("/sequencia", async (c) => {
    const lista = await db.select().from(retornoSimbolicoSequencia);
    return c.json(lista);
  })

  // PUT /api/retorno-simbolico/sequencia/:id
  .put("/sequencia/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = (await c.req.json()) as any;
    const [updated] = await db
      .update(retornoSimbolicoSequencia)
      .set({
        ultimoNumero: Number(body.ultimoNumero ?? 0),
        prefixo: body.prefixo ?? "NRS",
        updatedAt: new Date(),
      })
      .where(eq(retornoSimbolicoSequencia.id, id))
      .returning();
    return c.json(updated);
  })

  // GET /api/retorno-simbolico
  .get("/", async (c) => {
    const lista = await db
      .select()
      .from(retornosSimbolicosEmitidos)
      .orderBy(desc(retornosSimbolicosEmitidos.createdAt))
      .limit(200);
    return c.json(lista);
  })

  // GET /api/retorno-simbolico/:id
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [ret] = await db
      .select()
      .from(retornosSimbolicosEmitidos)
      .where(eq(retornosSimbolicosEmitidos.id, id));
    if (!ret) return c.json({ error: "Não encontrado" }, 404);
    const refs = await db
      .select()
      .from(retornoSimbolicoRefs)
      .where(eq(retornoSimbolicoRefs.retornoSimbolicoId, id));
    return c.json({ ...ret, refs });
  })

  // POST /api/retorno-simbolico/emitir
  // Recebe nfEntrada* já resolvido pelo frontend (via resolver-nf-remessa ou vincular-remessa-manual)
  // NfEntrada é OPCIONAL no backend — o bloqueio é feito no frontend via modal de confirmação.
  .post("/emitir", async (c) => {
    try {
      const body = (await c.req.json()) as {
        nfeIds: number[];
        modalidade: "individual" | "lote";
        serie?: string;
        ambiente?: string;
        prefixo?: string;
        emitenteCnpj?: string;
        emitenteRazao?: string;
        emitenteUf?: string;
        destinatarioCnpj?: string;
        destinatarioRazao?: string;
        destinatarioUf?: string;
        observacaoExtra?: string;
        nfEntradaId?: number;
        nfEntradaChave?: string;
        nfEntradaNumero?: string;
        nfEntradaSerie?: string;
        nfEntradaRazao?: string;
        nfEntradaCnpj?: string;
        origemVinculoManual?: boolean;
        regimeNaoFiscal?: boolean; // true = operação não fiscal — sem transmissão SEFAZ, sem vínculos fiscais obrigatórios
      };

      const userId = c.req.header("x-user-id") ?? "system";
      const serie = body.serie ?? "1";
      const ambiente = body.ambiente ?? "homologacao";
      const prefixo = body.prefixo ?? "NRS";

      if (!body.nfeIds || body.nfeIds.length === 0) {
        return c.json({ error: "Informe ao menos uma NF-e" }, 400);
      }

      const nfesOriginais = await db
        .select()
        .from(nfes)
        .where(inArray(nfes.id, body.nfeIds));

      if (nfesOriginais.length === 0) {
        return c.json({ error: "NF-es não encontradas" }, 404);
      }

      const separacoesVinc = await db
        .select()
        .from(separacoes)
        .where(
          and(
            inArray(separacoes.nfeId, body.nfeIds),
            eq(separacoes.status, "finalizada")
          )
        );

      const valorTotalMercadorias = nfesOriginais.reduce(
        (sum, n) => sum + (n.valorTotal ?? 0),
        0
      );

      const isNaoFiscal = body.regimeNaoFiscal === true;
      const emitenteUf = body.emitenteUf ?? nfesOriginais[0]?.emitenteUf ?? "SP";
      const destinatarioUf = body.destinatarioUf ?? nfesOriginais[0]?.destinatarioUf ?? "SP";
      const cfop = isNaoFiscal ? "N/A" : (emitenteUf === destinatarioUf ? "5.949" : "6.949");

      const tagVinculo = body.origemVinculoManual ? " [Vínculo Manual]" : "";
      const refNFeTag = (!isNaoFiscal && body.nfEntradaChave) ? `<refNFe>${body.nfEntradaChave}</refNFe>` : "";
      const tagRegime = isNaoFiscal ? " [MODO NÃO FISCAL — Registro interno, sem transmissão SEFAZ]" : "";

      if (body.modalidade === "individual") {
        const retornosEmitidos = [];
        for (const nfe of nfesOriginais) {
          const { numero } = await getProximoNumero(serie, ambiente, prefixo);

          const obsIndividual = [
            `RETORNO SIMBÓLICO DE MERCADORIA DEPOSITADA${tagRegime} — CFOP ${cfop}`,
            `NF-e de saída vinculada: Nº ${nfe.numero ?? "s/n"} Série ${nfe.serie ?? "-"} | Chave: ${nfe.chaveAcesso}`,
            `Emitente: ${nfe.emitenteNome ?? nfe.emitenteCnpj ?? "-"}`,
            `Valor: R$ ${(nfe.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
            !isNaoFiscal && body.nfEntradaChave
              ? `NF-e de remessa referenciada${tagVinculo}: Nº ${body.nfEntradaNumero ?? "-"} Série ${body.nfEntradaSerie ?? "-"} | Chave: ${body.nfEntradaChave} | ${refNFeTag}`
              : (!isNaoFiscal ? "NF-e de remessa: não referenciada" : ""),
            !isNaoFiscal && body.nfEntradaRazao ? `Emitente da remessa: ${body.nfEntradaRazao}` : "",
            `Operação sem circulação física de mercadoria — Retorno Simbólico 3PL`,
            body.observacaoExtra ? `Obs.: ${body.observacaoExtra}` : "",
          ]
            .filter(Boolean)
            .join(" | ");

          const [retorno] = await db
            .insert(retornosSimbolicosEmitidos)
            .values({
              numero,
              serie,
              nfeIdsVinculadas: String(nfe.id),
              emitenteCnpj: body.emitenteCnpj ?? nfe.destinatarioCnpj ?? "",
              emitenteRazao: body.emitenteRazao ?? nfe.destinatarioNome ?? "",
              emitenteUf,
              destinatarioCnpj: body.destinatarioCnpj ?? nfe.emitenteCnpj ?? "",
              destinatarioRazao: body.destinatarioRazao ?? nfe.emitenteNome ?? "",
              destinatarioUf,
              cfop,
              naturezaOperacao: isNaoFiscal
                ? "Registro Interno — Operação Não Fiscal (Retorno Simbólico 3PL)"
                : "Retorno Simbólico de Mercadoria Depositada",
              ambiente,
              modalidade: "individual",
              quantidadeNfsVinculadas: 1,
              valorTotalMercadorias: nfe.valorTotal ?? 0,
              observacoes: obsIndividual,
              status: "emitido",
              pdfGerado: false,
              regimeNaoFiscal: isNaoFiscal,
              userId,
              depositanteId: nfe.depositanteId,
              nfEntradaId: isNaoFiscal ? null : (body.nfEntradaId ?? null),
              nfEntradaChave: isNaoFiscal ? null : (body.nfEntradaChave ?? null),
              nfEntradaNumero: isNaoFiscal ? null : (body.nfEntradaNumero ?? null),
              nfEntradaSerie: isNaoFiscal ? null : (body.nfEntradaSerie ?? null),
              nfEntradaRazao: isNaoFiscal ? null : (body.nfEntradaRazao ?? null),
              nfEntradaCnpj: isNaoFiscal ? null : (body.nfEntradaCnpj ?? null),
            })
            .returning();

          const sep = separacoesVinc.find((s) => s.nfeId === nfe.id);
          await db.insert(retornoSimbolicoRefs).values({
            retornoSimbolicoId: retorno.id,
            nfeId: nfe.id,
            nfeChave: nfe.chaveAcesso,
            nfeNumero: nfe.numero ?? "",
            nfeSerie: nfe.serie ?? "",
            emitenteNome: nfe.emitenteNome ?? "",
            emitenteCnpj: nfe.emitenteCnpj ?? "",
            valorTotal: nfe.valorTotal ?? 0,
            dataEmissao: nfe.dataEmissao ?? null,
            separacaoId: sep?.id ?? null,
          });

          retornosEmitidos.push(retorno);
        }
        return c.json({ sucesso: true, modalidade: "individual", retornos: retornosEmitidos });

      } else {
        // lote
        const listaObs = nfesOriginais
          .map((n, i) => {
            const sep = separacoesVinc.find((s) => s.nfeId === n.id);
            return [
              `NF ${i + 1}: Nº ${n.numero ?? "s/n"} Série ${n.serie ?? "-"}`,
              `Chave: ${n.chaveAcesso}`,
              `Emitente: ${n.emitenteNome ?? n.emitenteCnpj ?? "-"}`,
              `Valor: R$ ${(n.valorTotal ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`,
              sep ? `Separação: #${sep.id} | Checkout: ${sep.checkoutStatus ?? "finalizado"}` : "",
            ]
              .filter(Boolean)
              .join(" | ");
          })
          .join("\n");

        const refNFeTagLote = (!isNaoFiscal && body.nfEntradaChave) ? `<refNFe>${body.nfEntradaChave}</refNFe>` : "";

        const obsCompleta = [
          `RETORNO SIMBÓLICO DE MERCADORIA DEPOSITADA${tagRegime} — EMISSÃO EM LOTE — CFOP ${cfop}`,
          !isNaoFiscal && body.nfEntradaChave
            ? `NF-e de remessa referenciada${tagVinculo}: Nº ${body.nfEntradaNumero ?? "-"} Série ${body.nfEntradaSerie ?? "-"} | Chave: ${body.nfEntradaChave} | ${refNFeTagLote}`
            : (!isNaoFiscal ? "NF-e de remessa: não referenciada" : ""),
          !isNaoFiscal && body.nfEntradaRazao ? `Emitente da remessa: ${body.nfEntradaRazao}` : "",
          `NF-es de saída vinculadas (${nfesOriginais.length}):`,
          listaObs,
          `Operação sem circulação física de mercadoria — Retorno Simbólico 3PL`,
          body.observacaoExtra ? `\nObs. adicional: ${body.observacaoExtra}` : "",
        ]
          .filter(Boolean)
          .join("\n");

        const { numero } = await getProximoNumero(serie, ambiente, prefixo);

        const [retorno] = await db
          .insert(retornosSimbolicosEmitidos)
          .values({
            numero,
            serie,
            nfeIdsVinculadas: body.nfeIds.join(","),
            emitenteCnpj: body.emitenteCnpj ?? nfesOriginais[0]?.destinatarioCnpj ?? "",
            emitenteRazao: body.emitenteRazao ?? nfesOriginais[0]?.destinatarioNome ?? "",
            emitenteUf,
            destinatarioCnpj: body.destinatarioCnpj ?? nfesOriginais[0]?.emitenteCnpj ?? "",
            destinatarioRazao: body.destinatarioRazao ?? nfesOriginais[0]?.emitenteNome ?? "",
            destinatarioUf,
            cfop,
            naturezaOperacao: isNaoFiscal
              ? "Registro Interno — Operação Não Fiscal (Retorno Simbólico 3PL)"
              : "Retorno Simbólico de Mercadoria Depositada",
            ambiente,
            modalidade: "lote",
            quantidadeNfsVinculadas: nfesOriginais.length,
            valorTotalMercadorias,
            observacoes: obsCompleta,
            status: "emitido",
            pdfGerado: false,
            regimeNaoFiscal: isNaoFiscal,
            userId,
            depositanteId: nfesOriginais[0]?.depositanteId ?? null,
            nfEntradaId: isNaoFiscal ? null : (body.nfEntradaId ?? null),
            nfEntradaChave: isNaoFiscal ? null : (body.nfEntradaChave ?? null),
            nfEntradaNumero: isNaoFiscal ? null : (body.nfEntradaNumero ?? null),
            nfEntradaSerie: isNaoFiscal ? null : (body.nfEntradaSerie ?? null),
            nfEntradaRazao: isNaoFiscal ? null : (body.nfEntradaRazao ?? null),
            nfEntradaCnpj: isNaoFiscal ? null : (body.nfEntradaCnpj ?? null),
          })
          .returning();

        for (const nfe of nfesOriginais) {
          const sep = separacoesVinc.find((s) => s.nfeId === nfe.id);
          await db.insert(retornoSimbolicoRefs).values({
            retornoSimbolicoId: retorno.id,
            nfeId: nfe.id,
            nfeChave: nfe.chaveAcesso,
            nfeNumero: nfe.numero ?? "",
            nfeSerie: nfe.serie ?? "",
            emitenteNome: nfe.emitenteNome ?? "",
            emitenteCnpj: nfe.emitenteCnpj ?? "",
            valorTotal: nfe.valorTotal ?? 0,
            dataEmissao: nfe.dataEmissao ?? null,
            separacaoId: sep?.id ?? null,
          });
        }

        return c.json({ sucesso: true, modalidade: "lote", retorno });
      }
    } catch (err: any) {
      console.error("[retorno-simbolico] emitir error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // POST /api/retorno-simbolico/:id/gerar-pdf
  .post("/:id/gerar-pdf", async (c) => {
    try {
      const id = Number(c.req.param("id"));
      const [ret] = await db
        .select()
        .from(retornosSimbolicosEmitidos)
        .where(eq(retornosSimbolicosEmitidos.id, id));
      if (!ret) return c.json({ error: "Retorno não encontrado" }, 404);

      const refs = await db
        .select()
        .from(retornoSimbolicoRefs)
        .where(eq(retornoSimbolicoRefs.retornoSimbolicoId, id));

      await db
        .update(retornosSimbolicosEmitidos)
        .set({ pdfGerado: true })
        .where(eq(retornosSimbolicosEmitidos.id, id));

      return c.json({ retorno: ret, refs });
    } catch (err: any) {
      return c.json({ error: err.message }, 500);
    }
  })

  // GET /api/retorno-simbolico/:id/dados-danfe — todos os dados para gerar DANFE e XML
  .get("/:id/dados-danfe", async (c) => {
    try {
      const id = Number(c.req.param("id"));

      // 1. Retorno
      const [ret] = await db
        .select()
        .from(retornosSimbolicosEmitidos)
        .where(eq(retornosSimbolicosEmitidos.id, id));
      if (!ret) return c.json({ error: "Retorno não encontrado" }, 404);

      // 2. Refs (NF-es vinculadas)
      const refs = await db
        .select()
        .from(retornoSimbolicoRefs)
        .where(eq(retornoSimbolicoRefs.retornoSimbolicoId, id));

      // 3. Emitente: empresa gestora principal (NT-TEF) ou por CNPJ do retorno
      let emitente: any = null;
      if (ret.emitenteCnpj) {
        const cnpjLimpo = ret.emitenteCnpj.replace(/\D/g, "");
        const [emp] = await db
          .select()
          .from(empresasGrupo)
          .where(eq(empresasGrupo.cnpj, ret.emitenteCnpj));
        if (emp) emitente = emp;
        else {
          // fallback: busca por CNPJ limpo em qualquer formato
          const todas = await db.select().from(empresasGrupo);
          emitente = todas.find(e => e.cnpj.replace(/\D/g, "") === cnpjLimpo) ?? null;
        }
      }
      // Se ainda não achou, pega a principal
      if (!emitente) {
        const [principal] = await db
          .select()
          .from(empresasGrupo)
          .where(eq(empresasGrupo.principal, true));
        emitente = principal ?? null;
      }

      // 4. Destinatário: depositante
      let destinatario: any = null;
      if (ret.destinatarioCnpj) {
        const cnpjLimpo = ret.destinatarioCnpj.replace(/\D/g, "");
        const todos = await db.select().from(depositantes);
        destinatario = todos.find(d => d.cnpj.replace(/\D/g, "") === cnpjLimpo) ?? null;
      }

      // 5. Itens: montar a partir das refs (cada ref = 1 item na NF de retorno)
      const itens = refs.map(ref => ({
        codigo: ref.nfeChave?.slice(-8) ?? ref.nfeNumero ?? "REF",
        descricao: `REF NF ${ref.nfeNumero ?? "?"}/${ref.nfeSerie ?? "1"} - ${ref.emitenteNome ?? ""}`,
        ncm: "21011200",
        cfop: ret.cfop?.replace(".", "") ?? "5907",
        unidade: "NF",
        quantidade: 1,
        valorUnitario: ref.valorTotal ?? 0,
        valorTotal: ref.valorTotal ?? 0,
      }));

      // Se não há refs, usa o valor total como 1 item
      if (itens.length === 0) {
        itens.push({
          codigo: `NRS${ret.numero}`,
          descricao: `RETORNO SIMBOLICO ${ret.numero}/${ret.serie}`,
          ncm: "21011200",
          cfop: ret.cfop?.replace(".", "") ?? "5907",
          unidade: "NF",
          quantidade: 1,
          valorUnitario: ret.valorTotalMercadorias ?? 0,
          valorTotal: ret.valorTotalMercadorias ?? 0,
        });
      }

      // 6. Parse endereço emitente e destinatário
      function parseEndereco(str: string | null) {
        if (!str) return { logradouro: "", numero: "", bairro: "", municipio: "", uf: "", cep: "" };
        // Tenta parsear "RUA X, N - BAIRRO - CIDADE/UF - CEP 00000-000"
        const match = str.match(/^(.*?),\s*(\d+[^-]*)?[-\s]*([^-]*)?[-\s]*([^/]*)\/([A-Z]{2}).*?(\d{5}[-]?\d{3})?$/);
        if (match) {
          return {
            logradouro: (match[1] ?? "").trim(),
            numero: (match[2] ?? "S/N").trim(),
            bairro: (match[3] ?? "").trim(),
            municipio: (match[4] ?? "").trim(),
            uf: (match[5] ?? "SP").trim(),
            cep: (match[6] ?? "").replace(/\D/g, ""),
          };
        }
        return { logradouro: str.slice(0, 60), numero: "S/N", bairro: "", municipio: "", uf: "SP", cep: "" };
      }

      const endEmit = parseEndereco(emitente?.endereco ?? null);
      const endDest = parseEndereco(destinatario?.endereco ?? null);

      return c.json({
        retorno: ret,
        refs,
        itens,
        emitente: emitente ? {
          cnpj: emitente.cnpj ?? "",
          razaoSocial: emitente.razaoSocial ?? "",
          nomeFantasia: emitente.nomeFantasia ?? "",
          ie: emitente.ie ?? "",
          endereco: endEmit.logradouro,
          numero: endEmit.numero,
          bairro: endEmit.bairro || (emitente.cidade ?? ""),
          municipio: endEmit.municipio || (emitente.cidade ?? ""),
          uf: emitente.uf ?? endEmit.uf,
          cep: emitente.cep ?? endEmit.cep,
          fone: emitente.telefone ?? "",
          email: emitente.email ?? "",
        } : null,
        destinatario: destinatario ? {
          cnpj: destinatario.cnpj ?? "",
          razaoSocial: destinatario.razaoSocial ?? "",
          ie: destinatario.ie ?? "",
          endereco: endDest.logradouro,
          numero: endDest.numero,
          bairro: endDest.bairro,
          municipio: endDest.municipio,
          uf: destinatario.regimeTributario ? (endDest.uf || "SP") : (ret.destinatarioUf ?? "SP"),
          cep: endDest.cep,
          fone: destinatario.telefone ?? "",
          email: destinatario.email ?? "",
        } : {
          cnpj: ret.destinatarioCnpj ?? "",
          razaoSocial: ret.destinatarioRazao ?? "",
          ie: "",
          endereco: "",
          numero: "S/N",
          bairro: "",
          municipio: "",
          uf: ret.destinatarioUf ?? "SP",
          cep: "",
          fone: "",
          email: "",
        },
      });
    } catch (err: any) {
      console.error("[retorno-simbolico] dados-danfe error:", err);
      return c.json({ error: err.message }, 500);
    }
  })

  // DELETE /api/retorno-simbolico/:id
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db
      .update(retornosSimbolicosEmitidos)
      .set({ status: "cancelado" })
      .where(eq(retornosSimbolicosEmitidos.id, id));
    return c.json({ sucesso: true });
  })

  // ─── REGIME FISCAL POR DEPOSITANTE ───────────────────────────────────────────

  // GET /api/retorno-simbolico/regime/:depositanteId
  // Retorna o regime atual do depositante para o Retorno Simbólico
  .get("/regime/:depositanteId", async (c) => {
    try {
      const id = Number(c.req.param("depositanteId"));
      const [dep] = await db
        .select({
          id: depositantes.id,
          razaoSocial: depositantes.razaoSocial,
          cnpj: depositantes.cnpj,
          regimeNaoFiscal: depositantes.regimeRetornoSimbolicoNaoFiscal,
        })
        .from(depositantes)
        .where(eq(depositantes.id, id));
      if (!dep) return c.json({ error: "Depositante não encontrado" }, 404);
      return c.json({ depositanteId: id, regimeNaoFiscal: dep.regimeNaoFiscal ?? false });
    } catch (err: any) {
      return c.json({ error: err.message }, 500);
    }
  })

  // PUT /api/retorno-simbolico/regime/:depositanteId
  // Atualiza o regime do depositante (fiscal/não fiscal) — afeta SOMENTE o Retorno Simbólico
  .put("/regime/:depositanteId", async (c) => {
    try {
      const id = Number(c.req.param("depositanteId"));
      const { regimeNaoFiscal } = await c.req.json() as { regimeNaoFiscal: boolean };
      await db
        .update(depositantes)
        .set({ regimeRetornoSimbolicoNaoFiscal: regimeNaoFiscal, updatedAt: new Date() })
        .where(eq(depositantes.id, id));
      return c.json({
        sucesso: true,
        depositanteId: id,
        regimeNaoFiscal,
        mensagem: regimeNaoFiscal
          ? "Depositante configurado para modo NÃO FISCAL no Retorno Simbólico. Demais módulos (NF-e, Movimentações, etc.) não são afetados."
          : "Depositante restaurado para modo FISCAL no Retorno Simbólico.",
      });
    } catch (err: any) {
      return c.json({ error: err.message }, 500);
    }
  });
