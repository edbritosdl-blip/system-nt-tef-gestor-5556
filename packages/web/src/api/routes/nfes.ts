import { Hono } from "hono";
import { db, withRetry } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

// ─── Helper: extrai texto de tag XML ignorando namespace ───────────────────────
function getTag(xml: string, tag: string): string {
  const re = new RegExp(`<(?:[^:>]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[^:>]+:)?${tag}>`, "i");
  return (xml.match(re) || [])[1]?.trim() ?? "";
}

// ─── Helper: parse completo de NF-e XML ────────────────────────────────────────
function parseNFeXml(xmlContent: string) {
  const chaveMatch = xmlContent.match(/Id=["']NFe(\d{44})["']/);
  const chaveAcesso = chaveMatch ? chaveMatch[1] : `NF-${Date.now()}`;
  const numero = getTag(xmlContent, "nNF");
  const serie = getTag(xmlContent, "serie");

  const emitBlock = xmlContent.match(/<(?:[^:>]+:)?emit[\s\S]*?<\/(?:[^:>]+:)?emit>/)?.[0] ?? "";
  const emitenteCnpj = getTag(emitBlock, "CNPJ");
  const emitenteNome = getTag(emitBlock, "xNome");
  const emitEndBlock = emitBlock.match(/<(?:[^:>]+:)?enderEmit[\s\S]*?<\/(?:[^:>]+:)?enderEmit>/)?.[0] ?? "";
  const emitenteLogradouro = getTag(emitEndBlock, "xLgr");
  const emitenteNumero = getTag(emitEndBlock, "nro");
  const emitenteBairro = getTag(emitEndBlock, "xBairro");
  const emitenteMunicipio = getTag(emitEndBlock, "xMun");
  const emitenteUf = getTag(emitEndBlock, "UF");
  const emitenteEndereco = [emitenteLogradouro, emitenteNumero, emitenteBairro].filter(Boolean).join(", ");

  const destBlock = xmlContent.match(/<(?:[^:>]+:)?dest[\s\S]*?<\/(?:[^:>]+:)?dest>/)?.[0] ?? "";
  const destinatarioCnpj = getTag(destBlock, "CNPJ") || getTag(destBlock, "CPF");
  const destinatarioNome = getTag(destBlock, "xNome");
  const destEndBlock = destBlock.match(/<(?:[^:>]+:)?enderDest[\s\S]*?<\/(?:[^:>]+:)?enderDest>/)?.[0] ?? "";
  const destinatarioLogradouro = getTag(destEndBlock, "xLgr");
  const destinatarioNumero = getTag(destEndBlock, "nro");
  const destinatarioBairro = getTag(destEndBlock, "xBairro");
  const destinatarioMunicipio = getTag(destEndBlock, "xMun");
  const destinatarioUf = getTag(destEndBlock, "UF");
  const destinatarioCep = getTag(destEndBlock, "CEP");
  const destinatarioEndereco = [destinatarioLogradouro, destinatarioNumero, destinatarioBairro].filter(Boolean).join(", ");

  const transpBlock = xmlContent.match(/<(?:[^:>]+:)?transp[\s\S]*?<\/(?:[^:>]+:)?transp>/)?.[0] ?? "";
  const transpVeicBlock = transpBlock.match(/<(?:[^:>]+:)?transporta[\s\S]*?<\/(?:[^:>]+:)?transporta>/)?.[0] ?? transpBlock;
  const transportadoraNome = getTag(transpVeicBlock, "xNome");
  const transportadoraCnpj = getTag(transpVeicBlock, "CNPJ");

  const icmsBlock = xmlContent.match(/<(?:[^:>]+:)?ICMSTot[\s\S]*?<\/(?:[^:>]+:)?ICMSTot>/)?.[0] ?? "";
  const vNFStr = getTag(icmsBlock, "vNF") || getTag(xmlContent, "vNF");
  const valorTotalNfe = vNFStr ? parseFloat(vNFStr) : 0;

  // Data emissão
  const dhEmi = getTag(xmlContent, "dhEmi") || getTag(xmlContent, "dEmi");
  const dataEmissao = dhEmi ? new Date(dhEmi) : null;

  // CFOP: extrair do primeiro <det>
  const firstDetMatch = xmlContent.match(/<(?:[^:>]+:)?det\s[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?det>/);
  const cfop = firstDetMatch ? getTag(firstDetMatch[1], "CFOP") : "";

  // Itens
  const detRe = /<(?:[^:>]+:)?det\s[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?det>/g;
  const itemMatches = [...xmlContent.matchAll(detRe)];
  const itens = itemMatches.map((m: RegExpMatchArray) => {
    const content = m[1];
    const codigo = getTag(content, "cProd");
    const descricao = getTag(content, "xProd");
    const eanRaw = getTag(content, "cEAN");
    const ean = (eanRaw && eanRaw !== "SEM GTIN" && eanRaw !== "000000000000000") ? eanRaw : null;
    const ncm = getTag(content, "NCM");
    const cest = getTag(content, "CEST");
    const quantidade = parseFloat(getTag(content, "qCom") || "0");
    const unidade = getTag(content, "uCom") || "UN";
    const valorUnitario = parseFloat(getTag(content, "vUnCom") || "0");
    const valorTotal = parseFloat(getTag(content, "vProd") || "0");
    return { codigo, descricao, ean, ncm, cest, quantidade, unidade, valorUnitario, valorTotal };
  });

  return {
    chaveAcesso, numero, serie, cfop,
    emitenteCnpj, emitenteNome, emitenteEndereco, emitenteMunicipio, emitenteUf,
    destinatarioCnpj, destinatarioNome, destinatarioEndereco, destinatarioMunicipio, destinatarioUf, destinatarioCep,
    transportadoraNome, transportadoraCnpj,
    valorTotalNfe, dataEmissao, itens,
  };
}

// ─── Classificar CFOP via tabela cfops_classificacao ──────────────────────────
async function classificarCfop(cfop: string): Promise<{ direcao: string; descricao: string } | null> {
  if (!cfop) return null;
  // Normaliza: "1102" → "1.102", "1.102" → "1.102"
  const normalized = cfop.includes(".") ? cfop : `${cfop.slice(0, 1)}.${cfop.slice(1)}`;
  const rows = await withRetry(() => db.select()
    .from(schema.cfopsClassificacao)
    .where(eq(schema.cfopsClassificacao.cfop, normalized))
    .limit(1));
  if (rows.length === 0) return null;
  return { direcao: rows[0].direcao, descricao: rows[0].descricao };
}

// ─── Auto-setup: cria posição padrão, produtos e saldo inicial ─────────────────
async function autoSetupFromNfe(
  depositanteId: number,
  nfeId: number,
  emitenteNome: string | null,
  itens: Array<{
    id: number;
    codigo: string;
    descricao: string;
    ean: string | null;
    ncm: string | null;
    quantidade: number;
    unidade: string | null;
    valorUnitario: number | null;
    valorTotal: number | null;
  }>,
  userId: string,
  direcao: string  // "entrada" | "saida" | "saida_fiscal"
) {
  // CFOP fiscal apenas — não movimenta estoque
  if (direcao === "saida_fiscal") {
    await db.update(schema.nfes)
      .set({ status: "processada" })
      .where(eq(schema.nfes.id, nfeId));
    return {
      posicaoCriada: false,
      produtosCriados: 0,
      produtosAtualizados: 0,
      movimentacoesCriadas: 0,
      saidaFiscal: true,
    };
  }

  // 1. Garantir posição padrão "GERAL" para este depositante
  const posicaoExistente = await db.select().from(schema.posicoes)
    .where(and(
      eq(schema.posicoes.depositanteId, depositanteId),
      eq(schema.posicoes.rua, "GERAL")
    )).limit(1);

  let posicao = posicaoExistente[0];
  let posicaoCriada = false;

  if (!posicao) {
    const [novaPosicao] = await db.insert(schema.posicoes).values({
      depositanteId,
      rua: "GERAL",
      coluna: "01",
      nivel: "01",
      endereco: "Estoque Geral",
      quantidade: 0,
      ativo: true,
    }).returning();
    posicao = novaPosicao;
    posicaoCriada = true;
  }

  // 2. Para cada item: encontrar ou criar produto + gerar saldo
  const produtosCriados: number[] = [];
  const produtosAtualizados: number[] = [];

  for (const item of itens) {
    // Buscar produto existente por codigo + depositante
    const produtoExistente = await db.select().from(schema.produtos)
      .where(and(
        eq(schema.produtos.depositanteId, depositanteId),
        eq(schema.produtos.codigo, item.codigo)
      )).limit(1);

    let produtoId: number;

    if (produtoExistente.length === 0) {
      const [novoProduto] = await db.insert(schema.produtos).values({
        depositanteId,
        codigo: item.codigo,
        descricao: item.descricao,
        ean: item.ean ?? null,
        ncm: item.ncm ?? null,
        unidade: item.unidade ?? "UN",
        precoCompra: item.valorUnitario ?? 0,
        precoVenda: 0,
        estoqueMinimo: 0,
        estoqueMaximo: 0,
        estoqueAtual: 0,
        categoria: null,
        fornecedor: emitenteNome ?? null,
        ativo: true,
      }).returning();
      produtoId = novoProduto.id;
      produtosCriados.push(produtoId);
    } else {
      produtoId = produtoExistente[0].id;
      const p = produtoExistente[0];
      const updates: Record<string, any> = {};
      if ((!p.precoCompra || p.precoCompra === 0) && item.valorUnitario) {
        updates.precoCompra = item.valorUnitario;
      }
      if (!p.ean && item.ean) updates.ean = item.ean;
      if (!p.ncm && item.ncm) updates.ncm = item.ncm;
      if (!p.fornecedor && emitenteNome) updates.fornecedor = emitenteNome;
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = new Date();
        await db.update(schema.produtos).set(updates).where(eq(schema.produtos.id, produtoId));
      }
      produtosAtualizados.push(produtoId);
    }

    // Vincular item da NF ao produto
    await db.update(schema.nfeItens)
      .set({ produtoId })
      .where(eq(schema.nfeItens.id, item.id));

    // Delta de estoque conforme direção CFOP
    const [produtoAtual] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, produtoId));
    const anterior = produtoAtual?.estoqueAtual ?? 0;
    const qtd = item.quantidade ?? 0;
    const delta = direcao === "saida" ? -qtd : qtd;
    const novo = anterior + delta;

    await db.update(schema.produtos)
      .set({ estoqueAtual: novo, updatedAt: new Date() })
      .where(eq(schema.produtos.id, produtoId));

    // Registrar movimentação
    await db.insert(schema.movimentacoes).values({
      depositanteId,
      produtoId,
      tipo: direcao === "saida" ? "saida" : "entrada",
      quantidade: qtd,
      quantidadeAnterior: anterior,
      quantidadePos: novo,
      valorUnitario: item.valorUnitario ?? 0,
      nfeId,
      motivo: "Importação automática de NF-e",
      userId,
    });

    // Atualizar quantidade na posição
    const posQtdAtual = posicao.quantidade ?? 0;
    const novaPosQtd = direcao === "saida" ? posQtdAtual - qtd : posQtdAtual + qtd;
    await db.update(schema.posicoes)
      .set({ quantidade: novaPosQtd })
      .where(eq(schema.posicoes.id, posicao.id));
  }

  // Marcar NF como processada automaticamente
  await db.update(schema.nfes)
    .set({ status: "processada" })
    .where(eq(schema.nfes.id, nfeId));

  return {
    posicao,
    posicaoCriada,
    produtosCriados: produtosCriados.length,
    produtosAtualizados: produtosAtualizados.length,
    movimentacoesCriadas: itens.length,
  };
}

// ─── Rotas ─────────────────────────────────────────────────────────────────────
export const nfesRoutes = new Hono()
  .use(requireAuth)

  // NF-es importadas HOJE — para uso na Roteirização
  .get("/hoje", async (c) => {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todaySec = Math.floor(today.getTime() / 1000);
      const rows = await db.select({
        id:                   schema.nfes.id,
        numero:               schema.nfes.numero,
        serie:                schema.nfes.serie,
        chaveAcesso:          schema.nfes.chaveAcesso,
        destinatarioNome:     schema.nfes.destinatarioNome,
        destinatarioCnpj:     schema.nfes.destinatarioCnpj,
        destinatarioEndereco: schema.nfes.destinatarioEndereco,
        destinatarioCep:      schema.nfes.destinatarioCep,
        destinatarioMunicipio:schema.nfes.destinatarioMunicipio,
        destinatarioUf:       schema.nfes.destinatarioUf,
        emitenteNome:         schema.nfes.emitenteNome,
        valorTotal:           schema.nfes.valorTotal,
        dataEmissao:          schema.nfes.dataEmissao,
        createdAt:            schema.nfes.createdAt,
        depositanteId:        schema.nfes.depositanteId,
      })
      .from(schema.nfes)
      .where(sql`(${schema.nfes.createdAt} IS NOT NULL AND ${schema.nfes.createdAt} >= ${todaySec})`)
      .orderBy(desc(schema.nfes.createdAt))
      .limit(500);
      return c.json({ nfes: rows });
    } catch (err: any) {
      console.error("[nfes/hoje]", err?.message ?? err);
      return c.json({ error: "Erro ao buscar NF-es de hoje", detail: err?.message }, 500);
    }
  })

  // Listar NFs — SEM filtro por depositante: exibe todas independente da seleção
  // O vínculo com depositante ocorre apenas na conclusão dos processos (checkout/conferência)
  .get("/", async (c) => {
    const rows = await db.select().from(schema.nfes)
      .orderBy(desc(schema.nfes.createdAt))
      .limit(500);
    return c.json({ nfes: rows }, 200);
  })

  // ─── CLASSIFICAR CFOP (preview antes de importar) ─────────────────────────
  .post("/classificar-cfop", async (c) => {
    const body = await c.req.json();
    const { cfop } = body;
    if (!cfop) return c.json({ message: "cfop obrigatório" }, 400);
    const resultado = await classificarCfop(cfop);
    if (!resultado) return c.json({ cfopDesconhecido: true, cfop }, 422);
    return c.json({ cfop, ...resultado }, 200);
  })

  // ─── IMPORTAR POR XML — com classificação CFOP automática ─────────────────
  .post("/importar-xml", async (c) => {
    try {
    const body = await c.req.json();
    const { depositanteId, xmlContent, userId } = body;

    if (!depositanteId) return c.json({ message: "depositanteId obrigatório" }, 400);
    if (!xmlContent) return c.json({ message: "xmlContent obrigatório" }, 400);

    const parsed = parseNFeXml(xmlContent);
    const {
      chaveAcesso, numero, serie, cfop,
      emitenteCnpj, emitenteNome, emitenteEndereco, emitenteMunicipio, emitenteUf,
      destinatarioCnpj, destinatarioNome, destinatarioEndereco, destinatarioMunicipio, destinatarioUf, destinatarioCep,
      transportadoraNome, transportadoraCnpj,
      valorTotalNfe, dataEmissao, itens,
    } = parsed;

    // ─── Classificar CFOP automaticamente ─────────────────────────────────
    const cfopClassificado = cfop ? await classificarCfop(cfop) : null;
    if (cfop && !cfopClassificado) {
      // CFOP desconhecido — bloquear e pedir intervenção manual
      return c.json({
        cfopDesconhecido: true,
        cfop,
        message: `CFOP ${cfop} não está cadastrado na tabela de classificação. Cadastre o CFOP antes de importar.`,
      }, 422);
    }

    const direcao = cfopClassificado?.direcao ?? "entrada";
    // Para fins fiscais: tipo "saida" se saida ou saida_fiscal, senão "entrada"
    const tipoNfe = direcao === "entrada" ? "entrada" : "saida";

    // Verificar duplicata
    const existing = await db.select().from(schema.nfes).where(eq(schema.nfes.chaveAcesso, chaveAcesso));
    if (existing.length > 0) return c.json({ message: "NF-e já importada", nfe: existing[0] }, 409);

    // Inserir NF com CFOP classificado
    const [nfe] = await db.insert(schema.nfes).values({
      depositanteId,
      chaveAcesso,
      numero: numero || null,
      serie: serie || null,
      tipo: tipoNfe,
      cfop: cfop || null,
      direcaoCfop: direcao,
      emitenteCnpj: emitenteCnpj || null,
      emitenteNome: emitenteNome || null,
      emitenteEndereco: emitenteEndereco || null,
      emitenteMunicipio: emitenteMunicipio || null,
      emitenteUf: emitenteUf || null,
      destinatarioCnpj: destinatarioCnpj || null,
      destinatarioNome: destinatarioNome || null,
      destinatarioEndereco: destinatarioEndereco || null,
      destinatarioMunicipio: destinatarioMunicipio || null,
      destinatarioUf: destinatarioUf || null,
      destinatarioCep: destinatarioCep || null,
      transportadoraNome: transportadoraNome || null,
      transportadoraCnpj: transportadoraCnpj || null,
      dataEmissao: dataEmissao ?? undefined,
      valorTotal: valorTotalNfe,
      status: "pendente",
      xmlContent,
      userId,
    }).returning();

    // Inserir itens da NF e buscar com IDs
    let nfeItensInseridos: typeof schema.nfeItens.$inferSelect[] = [];
    if (itens.length > 0) {
      nfeItensInseridos = await db.insert(schema.nfeItens).values(
        itens.map(item => ({
          nfeId: nfe.id,
          codigo: item.codigo,
          descricao: item.descricao,
          ean: item.ean ?? null,
          ncm: item.ncm ?? null,
          quantidade: item.quantidade,
          unidade: item.unidade,
          valorUnitario: item.valorUnitario,
          valorTotal: item.valorTotal,
          quantidadeConferida: item.quantidade,
          statusConferencia: "ok",
        }))
      ).returning();
    }

    // Auto-setup: criar posição, produtos, saldo (respeitando direção CFOP)
    let setup = null;
    if (nfeItensInseridos.length > 0) {
      setup = await autoSetupFromNfe(
        depositanteId,
        nfe.id,
        emitenteNome,
        nfeItensInseridos,
        userId ?? "sistema",
        direcao
      );
    }

    // Buscar itens e NF atualizados
    const itensAtualizados = await db.select().from(schema.nfeItens)
      .where(eq(schema.nfeItens.nfeId, nfe.id));
    const [nfeAtualizada] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfe.id));

    return c.json({
      nfe: nfeAtualizada,
      itens: itensAtualizados,
      setup,
      cfop,
      direcao,
      cfopDescricao: cfopClassificado?.descricao ?? null,
    }, 201);
    } catch (err: any) {
      console.error("[importar-xml error]", err);
      return c.json({ message: err?.message ?? "Erro ao importar XML" }, 500);
    }
  })

  // Importar por chave de acesso
  .post("/importar-chave", async (c) => {
    const body = await c.req.json();
    const { depositanteId, chaveAcesso, tipo, userId } = body;
    if (!chaveAcesso || chaveAcesso.length !== 44) return c.json({ message: "Chave inválida" }, 400);
    const existing = await db.select().from(schema.nfes).where(eq(schema.nfes.chaveAcesso, chaveAcesso));
    if (existing.length > 0) return c.json({ nfe: existing[0], message: "Já importada" }, 200);
    const [nfe] = await db.insert(schema.nfes).values({
      depositanteId,
      chaveAcesso,
      tipo: tipo ?? "entrada",
      status: "pendente",
      userId,
    }).returning();
    return c.json({ nfe, message: "NF registrada — consulte SEFAZ para obter dados completos" }, 201);
  })

  // Detalhe de uma NF
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, id));
    if (!nfe) return c.json({ message: "Não encontrada" }, 404);
    const itens = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.nfeId, id));
    return c.json({ nfe, itens }, 200);
  })

  // Conferir item manualmente (divergência)
  .post("/:id/conferir-item", async (c) => {
    const nfeId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { itemId, quantidadeConferida } = body;
    const [item] = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.id, itemId));
    if (!item) return c.json({ message: "Item não encontrado" }, 404);
    const statusConferencia = Math.abs((item.quantidade ?? 0) - quantidadeConferida) < 0.001 ? "ok" : "divergente";
    const [updated] = await db.update(schema.nfeItens)
      .set({ quantidadeConferida, statusConferencia })
      .where(eq(schema.nfeItens.id, itemId)).returning();
    const allItems = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.nfeId, nfeId));
    const allDone = allItems.every(i => i.statusConferencia !== "pendente");
    const hasDivergent = allItems.some(i => i.statusConferencia === "divergente");
    if (allDone) {
      await db.update(schema.nfes).set({ status: hasDivergent ? "divergente" : "conferida" }).where(eq(schema.nfes.id, nfeId));
    }
    return c.json({ item: updated }, 200);
  })

  // Processar NF manualmente (para NFs importadas antes do auto-setup)
  .post("/:id/processar", async (c) => {
    const nfeId = Number(c.req.param("id"));
    const body = await c.req.json();
    const { userId } = body;
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);
    if (nfe.status === "processada") return c.json({ message: "NF já processada" }, 409);

    const itens = await db.select().from(schema.nfeItens).where(eq(schema.nfeItens.nfeId, nfeId));
    const direcao = (nfe as any).direcaoCfop ?? (nfe.tipo === "entrada" ? "entrada" : "saida");

    if (direcao === "saida_fiscal") {
      await db.update(schema.nfes).set({ status: "processada" }).where(eq(schema.nfes.id, nfeId));
      return c.json({ success: true, saidaFiscal: true }, 200);
    }

    for (const item of itens) {
      if (!item.produtoId) continue;
      const [produto] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, item.produtoId));
      if (!produto) continue;
      const anterior = produto.estoqueAtual ?? 0;
      const qtd = item.quantidadeConferida ?? item.quantidade ?? 0;
      const delta = direcao === "saida" ? -qtd : qtd;
      const novo = anterior + delta;
      await db.update(schema.produtos)
        .set({ estoqueAtual: novo, updatedAt: new Date() })
        .where(eq(schema.produtos.id, item.produtoId));
      await db.insert(schema.movimentacoes).values({
        depositanteId: nfe.depositanteId,
        produtoId: item.produtoId,
        tipo: direcao === "saida" ? "saida" : "entrada",
        quantidade: Math.abs(qtd),
        quantidadeAnterior: anterior,
        quantidadePos: novo,
        valorUnitario: item.valorUnitario,
        nfeId,
        userId,
      });
    }
    await db.update(schema.nfes).set({ status: "processada" }).where(eq(schema.nfes.id, nfeId));
    return c.json({ success: true }, 200);
  })

  // Cancelar separação de uma NF
  .post("/:id/cancelar-separacao", async (c) => {
    const nfeId = Number(c.req.param("id"));
    const body = await c.req.json().catch(() => ({}));
    const { motivo, userId } = body as { motivo?: string; userId?: string };
    const [nfe] = await db.select().from(schema.nfes).where(eq(schema.nfes.id, nfeId));
    if (!nfe) return c.json({ message: "NF não encontrada" }, 404);
    if (nfe.status === "cancelada") return c.json({ message: "NF já cancelada" }, 409);
    await db.update(schema.nfes)
      .set({ status: "cancelada" })
      .where(eq(schema.nfes.id, nfeId));
    return c.json({ success: true, message: `NF ${nfe.numero}/${nfe.serie} cancelada.` }, 200);
  })

  // Renomear local de estoque (posição GERAL do depositante)
  .patch("/posicao-geral/:depositanteId", async (c) => {
    const depositanteId = Number(c.req.param("depositanteId"));
    const { nome } = await c.req.json();
    if (!nome?.trim()) return c.json({ message: "Nome obrigatório" }, 400);
    const [posicao] = await db.update(schema.posicoes)
      .set({ endereco: nome.trim() })
      .where(and(
        eq(schema.posicoes.depositanteId, depositanteId),
        eq(schema.posicoes.rua, "GERAL")
      )).returning();
    if (!posicao) return c.json({ message: "Posição não encontrada" }, 404);
    return c.json({ posicao }, 200);
  });
