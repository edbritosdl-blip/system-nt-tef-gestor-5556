/**
 * Rotas Fiscais 3PL — emissão NF-e, consulta, cancelamento, inutilização
 */
import { Hono } from "hono";
import { db } from "../database";
import {
  nfeEmitidas, nfeEmitidaItens, vinculosRetorno, seriesNfe,
  nfeInutilizacoes, certificadosDigitais, cfops, depositantes, produtos,
  configuracoesFiscais
} from "../database/schema";
import { eq, and, desc, like, inArray } from "drizzle-orm";
import { buildXmlNFe, CFOPS_3PL } from "../lib/nfe-builder";
import { assinarXmlNfe } from "../lib/certificado";
import { autorizarNFe, consultarNFe, cancelarNFe, inutilizarNFe, statusServico } from "../lib/sefaz-client";

export const fiscalRoutes = new Hono()

// ── Status SEFAZ ──────────────────────────────────────────────────────────────
.get("/status-sefaz", async (c) => {
  const ambiente = (c.req.query("ambiente") ?? "homologacao") as "homologacao" | "producao";
  const status = await statusServico(ambiente);
  return c.json(status);
})

// ── CFOPs ─────────────────────────────────────────────────────────────────────
.get("/cfops", async (c) => {
  const lista = await db.select().from(cfops);
  return c.json(lista);
})

// Seed CFOPs padrão 3PL
.post("/cfops/seed", async (c) => {
  const cfopsData = [
    { codigo: "5.905", descricao: "Remessa para depósito fechado ou armazém geral", tipo: "remessa", operacao: "saida" },
    { codigo: "6.905", descricao: "Remessa para depósito fechado ou armazém geral (interestadual)", tipo: "remessa", operacao: "saida" },
    { codigo: "5.906", descricao: "Retorno de mercadoria depositada em depósito fechado ou armazém geral", tipo: "retorno", operacao: "saida" },
    { codigo: "6.906", descricao: "Retorno de mercadoria depositada em depósito fechado ou armazém geral (interestadual)", tipo: "retorno", operacao: "saida" },
    { codigo: "5.949", descricao: "Outra saída de mercadoria — Retorno Simbólico 3PL", tipo: "retorno_simbolico", operacao: "saida" },
    { codigo: "6.949", descricao: "Outra saída de mercadoria — Retorno Simbólico 3PL (interestadual)", tipo: "retorno_simbolico", operacao: "saida" },
    { codigo: "5.152", descricao: "Transferência de mercadoria adquirida ou recebida de terceiros", tipo: "transferencia", operacao: "saida" },
    { codigo: "6.152", descricao: "Transferência de mercadoria adquirida ou recebida de terceiros (interestadual)", tipo: "transferencia", operacao: "saida" },
    { codigo: "1.905", descricao: "Entrada de mercadoria recebida com fim específico de exportação", tipo: "entrada_armazem", operacao: "entrada" },
    { codigo: "2.905", descricao: "Entrada de mercadoria recebida com fim específico de exportação (interestadual)", tipo: "entrada_armazem", operacao: "entrada" },
  ];
  for (const c2 of cfopsData) {
    await db.insert(cfops).values(c2 as any).onConflictDoNothing();
  }
  return c.json({ ok: true, total: cfopsData.length });
})

// ── Séries ────────────────────────────────────────────────────────────────────
.get("/series", async (c) => {
  const lista = await db.select().from(seriesNfe);
  return c.json(lista);
})

.post("/series", async (c) => {
  const body = await c.req.json();
  const [created] = await db.insert(seriesNfe).values(body).returning();
  return c.json(created, 201);
})

// ── NF-e Emitidas — listagem ──────────────────────────────────────────────────
.get("/", async (c) => {
  const depositanteId = Number(c.req.query("depositanteId"));
  const tipo = c.req.query("tipo");
  const status = c.req.query("status");
  const ambiente = c.req.query("ambiente");

  const where: any[] = [];
  if (depositanteId) where.push(eq(nfeEmitidas.depositanteId, depositanteId));
  if (tipo) where.push(eq(nfeEmitidas.tipoOperacao, tipo));
  if (status) where.push(eq(nfeEmitidas.status, status));
  if (ambiente) where.push(eq(nfeEmitidas.ambiente, ambiente));

  const lista = await db
    .select()
    .from(nfeEmitidas)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(nfeEmitidas.createdAt))
    .limit(200);

  return c.json(lista);
})

// ── Vínculos Retorno Simbólico ────────────────────────────────────────────────
// IMPORTANTE: deve ficar ANTES de /:id para não ser capturado como param
.get("/vinculos", async (c) => {
  const depositanteId = Number(c.req.query("depositanteId"));
  const where = depositanteId ? eq(vinculosRetorno.depositanteId, depositanteId) : undefined;
  const lista = await db.select().from(vinculosRetorno).where(where).orderBy(desc(vinculosRetorno.createdAt));
  return c.json(lista);
})

.post("/vinculos", async (c) => {
  const body = await c.req.json() as any;
  const userId = c.req.header("x-user-id") ?? "system";
  const [vinc] = await db.insert(vinculosRetorno).values({ ...body, userId }).returning();
  return c.json(vinc, 201);
})

// ── Detalhe NF-e emitida ──────────────────────────────────────────────────────
.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const [nfe] = await db.select().from(nfeEmitidas).where(eq(nfeEmitidas.id, id));
  if (!nfe) return c.json({ error: "NF-e não encontrada" }, 404);
  const itens = await db.select().from(nfeEmitidaItens).where(eq(nfeEmitidaItens.nfeEmitidaId, id));
  return c.json({ ...nfe, itens });
})

// ── Criar NF-e (rascunho) ─────────────────────────────────────────────────────
.post("/", async (c) => {
  const body = await c.req.json() as any;
  const userId = c.req.header("x-user-id") ?? "system";

  // Próximo número da série
  const [serie] = await db
    .select()
    .from(seriesNfe)
    .where(and(
      eq(seriesNfe.cnpjEmitente, body.emitenteCnpj),
      eq(seriesNfe.serie, body.serie ?? "001"),
      eq(seriesNfe.ambiente, body.ambiente ?? "homologacao")
    ));

  if (!serie) return c.json({ error: "Série não cadastrada para este CNPJ/ambiente" }, 400);

  const proximoNumero = serie.ultimoNumero + 1;

  // Insere rascunho
  const [nfe] = await db.insert(nfeEmitidas).values({
    depositanteId: body.depositanteId,
    numero: String(proximoNumero),
    serie: serie.serie,
    ambiente: body.ambiente ?? "homologacao",
    tipoOperacao: body.tipoOperacao,
    cfop: body.cfop,
    naturezaOperacao: body.naturezaOperacao,
    emitenteCnpj: body.emitenteCnpj,
    emitenteRazao: body.emitenteRazao,
    emitenteEndereco: body.emitenteEndereco,
    emitenteUf: body.emitenteUf ?? "SP",
    emitenteIe: body.emitenteIe,
    destinatarioCnpj: body.destinatarioCnpj,
    destinatarioRazao: body.destinatarioRazao,
    destinatarioEndereco: body.destinatarioEndereco,
    destinatarioUf: body.destinatarioUf,
    destinatarioIe: body.destinatarioIe,
    valorProdutos: body.valorProdutos ?? 0,
    valorFrete: body.valorFrete ?? 0,
    valorTotal: (body.valorProdutos ?? 0) + (body.valorFrete ?? 0),
    modalidadeFrete: body.modalidadeFrete ?? "9",
    transportadoraCnpj: body.transportadoraCnpj,
    transportadoraNome: body.transportadoraNome,
    placaVeiculo: body.placaVeiculo,
    nfeOrigemId: body.nfeOrigemId,
    observacao: body.observacao,
    status: "rascunho",
    userId,
  }).returning();

  // Insere itens
  if (body.itens?.length) {
    await db.insert(nfeEmitidaItens).values(
      body.itens.map((item: any, idx: number) => ({
        nfeEmitidaId: nfe.id,
        numeroItem: idx + 1,
        produtoId: item.produtoId,
        codigo: item.codigo,
        descricao: item.descricao,
        ncm: item.ncm,
        cfop: body.cfop,
        unidade: item.unidade ?? "UN",
        ean: item.ean,
        quantidade: item.quantidade,
        valorUnitario: item.valorUnitario,
        valorTotal: item.valorTotal,
        cstIcms: item.cstIcms ?? "041",
        origemMercadoria: item.origemMercadoria ?? "0",
      }))
    );
  }

  return c.json(nfe, 201);
})

// ── Emitir NF-e (assinar + enviar SEFAZ) ─────────────────────────────────────
.post("/:id/emitir", async (c) => {
  const id = Number(c.req.param("id"));

  const [nfe] = await db.select().from(nfeEmitidas).where(eq(nfeEmitidas.id, id));
  if (!nfe) return c.json({ error: "NF-e não encontrada" }, 404);
  if (!["rascunho", "rejeitada"].includes(nfe.status)) {
    return c.json({ error: `NF-e com status '${nfe.status}' não pode ser emitida` }, 400);
  }

  // Busca certificado do operador
  const [cert] = await db
    .select()
    .from(certificadosDigitais)
    .where(and(
      eq(certificadosDigitais.cnpjTitular, nfe.emitenteCnpj),
      eq(certificadosDigitais.ativo, true)
    ));

  if (!cert) return c.json({ error: "Certificado digital não encontrado para o CNPJ emitente" }, 400);

  // Busca itens
  const itens = await db.select().from(nfeEmitidaItens).where(eq(nfeEmitidaItens.nfeEmitidaId, id));

  // Busca série para reservar número
  const [serie] = await db
    .select()
    .from(seriesNfe)
    .where(and(
      eq(seriesNfe.cnpjEmitente, nfe.emitenteCnpj),
      eq(seriesNfe.serie, nfe.serie),
      eq(seriesNfe.ambiente, nfe.ambiente)
    ));

  // Parse endereços
  const parseEnd = (s: string | null) => {
    try { return JSON.parse(s ?? "{}"); } catch { return {}; }
  };
  const endEmit = parseEnd(nfe.emitenteEndereco);
  const endDest = parseEnd(nfe.destinatarioEndereco);

  // Monta dados para builder
  const dados = {
    numero: Number(nfe.numero),
    serie: nfe.serie,
    ambiente: nfe.ambiente as "homologacao" | "producao",
    tipoOperacao: nfe.tipoOperacao as any,
    cfopPrincipal: nfe.cfop,
    naturezaOperacao: nfe.naturezaOperacao,
    emitente: {
      cnpj: nfe.emitenteCnpj,
      razaoSocial: nfe.emitenteRazao,
      ie: nfe.emitenteIe ?? undefined,
      endereco: {
        logradouro: endEmit.logradouro ?? "Rua sem nome",
        numero: endEmit.numero ?? "S/N",
        complemento: endEmit.complemento,
        bairro: endEmit.bairro ?? "Centro",
        municipio: endEmit.municipio ?? "São Paulo",
        codigoMunicipio: endEmit.codigoMunicipio ?? "3550308",
        uf: nfe.emitenteUf ?? "SP",
        cep: endEmit.cep ?? "00000000",
        telefone: endEmit.telefone,
      },
    },
    destinatario: {
      cnpj: nfe.destinatarioCnpj,
      razaoSocial: nfe.destinatarioRazao,
      ie: nfe.destinatarioIe ?? undefined,
      endereco: {
        logradouro: endDest.logradouro ?? "Rua sem nome",
        numero: endDest.numero ?? "S/N",
        complemento: endDest.complemento,
        bairro: endDest.bairro ?? "Centro",
        municipio: endDest.municipio ?? "São Paulo",
        codigoMunicipio: endDest.codigoMunicipio ?? "3550308",
        uf: nfe.destinatarioUf ?? "SP",
        cep: endDest.cep ?? "00000000",
        telefone: endDest.telefone,
      },
    },
    itens: itens.map((item) => ({
      numeroItem: item.numeroItem,
      codigo: item.codigo,
      descricao: item.descricao,
      ncm: item.ncm ?? "99999999",
      cfop: item.cfop,
      unidade: item.unidade,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      valorTotal: item.valorTotal,
      ean: item.ean ?? undefined,
      cstIcms: item.cstIcms ?? "041",
      origemMercadoria: item.origemMercadoria ?? "0",
    })),
    valorFrete: nfe.valorFrete ?? 0,
    modalidadeFrete: nfe.modalidadeFrete ?? "9",
    transportadora: nfe.transportadoraCnpj ? {
      cnpj: nfe.transportadoraCnpj,
      nome: nfe.transportadoraNome ?? undefined,
      placa: nfe.placaVeiculo ?? undefined,
    } : undefined,
    observacao: nfe.observacao ?? undefined,
  };

  // Gera XML
  let xml: string, chaveAcesso: string;
  try {
    const resultado = buildXmlNFe(dados);
    xml = resultado.xml;
    chaveAcesso = resultado.chaveAcesso;
  } catch (e: any) {
    return c.json({ error: `Erro ao montar XML: ${e.message}` }, 500);
  }

  // Assina XML
  let xmlAssinado: string;
  try {
    xmlAssinado = assinarXmlNfe(xml, cert.pfxBase64, cert.senha);
  } catch (e: any) {
    return c.json({ error: `Erro ao assinar XML: ${e.message}` }, 500);
  }

  // Atualiza status para "enviando"
  await db.update(nfeEmitidas).set({
    status: "enviando",
    chaveAcesso,
    xmlEnviado: xmlAssinado,
    updatedAt: new Date(),
  }).where(eq(nfeEmitidas.id, id));

  // Envia para SEFAZ
  const retorno = await autorizarNFe(xmlAssinado, chaveAcesso, nfe.ambiente as any);

  // Atualiza com resultado
  const novoStatus = retorno.sucesso ? "autorizada" : "rejeitada";
  await db.update(nfeEmitidas).set({
    status: novoStatus,
    codigoStatus: retorno.cStat,
    motivoStatus: retorno.xMotivo,
    protocoloAutorizacao: retorno.protocolo,
    dataAutorizacao: retorno.sucesso ? new Date() : undefined,
    xmlAutorizado: retorno.sucesso ? retorno.xmlRetorno : undefined,
    updatedAt: new Date(),
  }).where(eq(nfeEmitidas.id, id));

  // Se autorizada e for retorno simbólico, atualiza vínculo
  if (retorno.sucesso && nfe.tipoOperacao === "retorno_simbolico" && nfe.nfeOrigemId) {
    await db.update(vinculosRetorno).set({
      statusCiclo: "retorno_emitido",
      nfeRetornoId: id,
    }).where(eq(vinculosRetorno.nfeRemessaId, nfe.nfeOrigemId));
  }

  // Atualiza numeração
  if (retorno.sucesso && serie) {
    await db.update(seriesNfe).set({
      ultimoNumero: Number(nfe.numero),
      updatedAt: new Date(),
    }).where(eq(seriesNfe.id, serie.id));
  }

  // ── RETORNO SIMBÓLICO AUTOMÁTICO ──────────────────────────────────────────
  // Se autorizada E é remessa E configuração = "auto", gera retorno simbólico
  let retornoSimbolicoGerado: { id: number; numero: string; autoEmitido?: boolean } | null = null;
  if (retorno.sucesso && nfe.tipoOperacao === "remessa") {
    const [cfgFiscal] = await db
      .select()
      .from(configuracoesFiscais)
      .where(eq(configuracoesFiscais.cnpjEmitente, nfe.emitenteCnpj));

    if (cfgFiscal?.retornoSimbolicoModo === "auto") {
      // Determina CFOP pelo UF destinatário
      const cfopRetorno = (nfe.destinatarioUf ?? "SP") === "SP" ? "5.949" : "6.949";

      // Próximo número de série
      const [serieRetorno] = await db
        .select()
        .from(seriesNfe)
        .where(and(
          eq(seriesNfe.cnpjEmitente, nfe.emitenteCnpj),
          eq(seriesNfe.serie, nfe.serie),
          eq(seriesNfe.ambiente, nfe.ambiente)
        ));

      if (serieRetorno) {
        const numeroRetorno = String(serieRetorno.ultimoNumero + 1);

        // Busca itens da remessa para espelhar
        const itensRemessa = await db
          .select()
          .from(nfeEmitidaItens)
          .where(eq(nfeEmitidaItens.nfeEmitidaId, id));

        const valorTotal = nfe.valorProdutos ?? 0;
        const obsAuto = cfgFiscal.observacaoPadraoRetorno
          || `Retorno simbólico automático referente à NF-e nº ${nfe.numero} — Chave: ${chaveAcesso}`;

        const [nfeRetornoAuto] = await db.insert(nfeEmitidas).values({
          depositanteId: nfe.depositanteId,
          numero: numeroRetorno,
          serie: serieRetorno.serie,
          ambiente: nfe.ambiente,
          tipoOperacao: "retorno_simbolico",
          cfop: cfopRetorno,
          naturezaOperacao: "Retorno Simbólico de Mercadoria — Operação 3PL (Automático)",
          emitenteCnpj: nfe.emitenteCnpj,
          emitenteRazao: nfe.emitenteRazao,
          emitenteEndereco: nfe.emitenteEndereco,
          emitenteUf: nfe.emitenteUf,
          emitenteIe: nfe.emitenteIe,
          destinatarioCnpj: nfe.destinatarioCnpj,
          destinatarioRazao: nfe.destinatarioRazao,
          destinatarioEndereco: nfe.destinatarioEndereco,
          destinatarioUf: nfe.destinatarioUf,
          valorProdutos: valorTotal,
          valorFrete: 0,
          valorTotal,
          modalidadeFrete: "9",
          nfeOrigemId: id, // vínculo com a remessa recém-autorizada
          observacao: obsAuto,
          status: "rascunho",
          userId: c.req.header("x-user-id") ?? "system",
        }).returning();

        // Espelha itens
        if (itensRemessa.length) {
          await db.insert(nfeEmitidaItens).values(
            itensRemessa.map((item, idx) => ({
              nfeEmitidaId: nfeRetornoAuto.id,
              numeroItem: idx + 1,
              produtoId: item.produtoId ?? undefined,
              codigo: item.codigo,
              descricao: item.descricao,
              ncm: item.ncm ?? "99999999",
              cfop: cfopRetorno,
              unidade: item.unidade ?? "UN",
              ean: item.ean ?? undefined,
              quantidade: item.quantidade,
              valorUnitario: item.valorUnitario,
              valorTotal: item.valorTotal,
              cstIcms: "041",
              origemMercadoria: "0",
            }))
          );
        }

        // Cria vínculo
        await db.insert(vinculosRetorno).values({
          depositanteId: nfe.depositanteId,
          nfeRemessaEmitidaId: id,
          nfeRetornoId: nfeRetornoAuto.id,
          statusCiclo: "pendente",
          observacao: "Gerado automaticamente pelo sistema",
          userId: c.req.header("x-user-id") ?? "system",
        });

        retornoSimbolicoGerado = { id: nfeRetornoAuto.id, numero: numeroRetorno };

        // Se também configurado para AUTO-EMITIR (emite direto, não só rascunho)
        if (cfgFiscal.retornoSimbolicoAutoEmitir) {
          // Reserva número
          await db.update(seriesNfe).set({
            ultimoNumero: serieRetorno.ultimoNumero + 1,
            updatedAt: new Date(),
          }).where(eq(seriesNfe.id, serieRetorno.id));

          // Busca certificado
          const [certRetorno] = await db
            .select()
            .from(certificadosDigitais)
            .where(and(
              eq(certificadosDigitais.cnpjTitular, nfe.emitenteCnpj),
              eq(certificadosDigitais.ativo, true)
            ));

          if (certRetorno) {
            try {
              const itensRetorno = await db
                .select()
                .from(nfeEmitidaItens)
                .where(eq(nfeEmitidaItens.nfeEmitidaId, nfeRetornoAuto.id));

              const parseEnd = (s: string | null) => {
                try { return JSON.parse(s ?? "{}"); } catch { return {}; }
              };
              const endEmit2 = parseEnd(nfe.emitenteEndereco);
              const endDest2 = parseEnd(nfe.destinatarioEndereco);

              const dadosRetorno = {
                numero: Number(numeroRetorno),
                serie: serieRetorno.serie,
                ambiente: nfe.ambiente as "homologacao" | "producao",
                tipoOperacao: "retorno_simbolico" as any,
                cfopPrincipal: cfopRetorno,
                naturezaOperacao: "Retorno Simbólico de Mercadoria — Operação 3PL",
                emitente: {
                  cnpj: nfe.emitenteCnpj,
                  razaoSocial: nfe.emitenteRazao,
                  ie: nfe.emitenteIe ?? undefined,
                  endereco: {
                    logradouro: endEmit2.logradouro ?? "Rua sem nome",
                    numero: endEmit2.numero ?? "S/N",
                    bairro: endEmit2.bairro ?? "Centro",
                    municipio: endEmit2.municipio ?? "São Paulo",
                    codigoMunicipio: endEmit2.codigoMunicipio ?? "3550308",
                    uf: nfe.emitenteUf ?? "SP",
                    cep: endEmit2.cep ?? "00000000",
                  },
                },
                destinatario: {
                  cnpj: nfe.destinatarioCnpj,
                  razaoSocial: nfe.destinatarioRazao,
                  ie: nfe.destinatarioIe ?? undefined,
                  endereco: {
                    logradouro: endDest2.logradouro ?? "Rua sem nome",
                    numero: endDest2.numero ?? "S/N",
                    bairro: endDest2.bairro ?? "Centro",
                    municipio: endDest2.municipio ?? "São Paulo",
                    codigoMunicipio: endDest2.codigoMunicipio ?? "3550308",
                    uf: nfe.destinatarioUf ?? "SP",
                    cep: endDest2.cep ?? "00000000",
                  },
                },
                itens: itensRetorno.map((item) => ({
                  numeroItem: item.numeroItem,
                  codigo: item.codigo,
                  descricao: item.descricao,
                  ncm: item.ncm ?? "99999999",
                  cfop: item.cfop,
                  unidade: item.unidade,
                  quantidade: item.quantidade,
                  valorUnitario: item.valorUnitario,
                  valorTotal: item.valorTotal,
                  ean: item.ean ?? undefined,
                  cstIcms: item.cstIcms ?? "041",
                  origemMercadoria: item.origemMercadoria ?? "0",
                })),
                valorFrete: 0,
                modalidadeFrete: "9",
                observacao: obsAuto,
              };

              const { xml: xmlRet, chaveAcesso: chaveRet } = buildXmlNFe(dadosRetorno);
              const xmlAssRet = assinarXmlNfe(xmlRet, certRetorno.pfxBase64, certRetorno.senha);

              await db.update(nfeEmitidas).set({
                status: "enviando", chaveAcesso: chaveRet, xmlEnviado: xmlAssRet, updatedAt: new Date(),
              }).where(eq(nfeEmitidas.id, nfeRetornoAuto.id));

              const retornoSefaz = await autorizarNFe(xmlAssRet, chaveRet, nfe.ambiente as any);
              const statusRet = retornoSefaz.sucesso ? "autorizada" : "rejeitada";

              await db.update(nfeEmitidas).set({
                status: statusRet,
                codigoStatus: retornoSefaz.cStat,
                motivoStatus: retornoSefaz.xMotivo,
                protocoloAutorizacao: retornoSefaz.protocolo,
                dataAutorizacao: retornoSefaz.sucesso ? new Date() : undefined,
                xmlAutorizado: retornoSefaz.sucesso ? retornoSefaz.xmlRetorno : undefined,
                updatedAt: new Date(),
              }).where(eq(nfeEmitidas.id, nfeRetornoAuto.id));

              if (retornoSefaz.sucesso) {
                await db.update(vinculosRetorno).set({
                  statusCiclo: "retorno_emitido",
                }).where(eq(vinculosRetorno.nfeRetornoId, nfeRetornoAuto.id));
              }

              retornoSimbolicoGerado = { ...retornoSimbolicoGerado, autoEmitido: retornoSefaz.sucesso };
            } catch (_e) {
              // Falha na auto-emissão não bloqueia retorno da remessa — fica como rascunho
            }
          }
        }
      }
    }
  }

  return c.json({
    sucesso: retorno.sucesso,
    cStat: retorno.cStat,
    xMotivo: retorno.xMotivo,
    protocolo: retorno.protocolo,
    chaveAcesso,
    status: novoStatus,
    ...(retornoSimbolicoGerado ? { retornoSimbolicoGerado } : {}),
  });
})

// ── Consultar NF-e no SEFAZ ───────────────────────────────────────────────────
.post("/:id/consultar", async (c) => {
  const id = Number(c.req.param("id"));
  const [nfe] = await db.select().from(nfeEmitidas).where(eq(nfeEmitidas.id, id));
  if (!nfe || !nfe.chaveAcesso) return c.json({ error: "NF-e não encontrada ou sem chave" }, 404);

  const retorno = await consultarNFe(nfe.chaveAcesso, nfe.ambiente as any);
  return c.json(retorno);
})

// ── Cancelar NF-e ─────────────────────────────────────────────────────────────
.post("/:id/cancelar", async (c) => {
  const id = Number(c.req.param("id"));
  const { justificativa } = await c.req.json();

  const [nfe] = await db.select().from(nfeEmitidas).where(eq(nfeEmitidas.id, id));
  if (!nfe) return c.json({ error: "NF-e não encontrada" }, 404);
  if (nfe.status !== "autorizada") return c.json({ error: "Apenas NF-e autorizada pode ser cancelada" }, 400);
  if (!nfe.chaveAcesso || !nfe.protocoloAutorizacao) return c.json({ error: "Chave ou protocolo ausentes" }, 400);
  if (!justificativa || justificativa.length < 15) return c.json({ error: "Justificativa mínima 15 caracteres" }, 400);

  const retorno = await cancelarNFe(
    nfe.chaveAcesso, nfe.protocoloAutorizacao, justificativa,
    nfe.emitenteCnpj, nfe.ambiente as any
  );

  if (retorno.sucesso) {
    await db.update(nfeEmitidas).set({
      status: "cancelada",
      codigoStatus: retorno.cStat,
      motivoStatus: retorno.xMotivo,
      xmlCancelamento: retorno.xmlRetorno,
      updatedAt: new Date(),
    }).where(eq(nfeEmitidas.id, id));
  }

  return c.json(retorno);
})

// ── Inutilizar numeração ──────────────────────────────────────────────────────
.post("/inutilizar", async (c) => {
  const body = await c.req.json() as any;
  const userId = c.req.header("x-user-id") ?? "system";

  const retorno = await inutilizarNFe(
    body.cnpjEmitente, body.serie,
    body.numeroInicio, body.numeroFim,
    body.justificativa, body.ambiente ?? "homologacao"
  );

  const [reg] = await db.insert(nfeInutilizacoes).values({
    cnpjEmitente: body.cnpjEmitente,
    serie: body.serie,
    numeroInicio: body.numeroInicio,
    numeroFim: body.numeroFim,
    justificativa: body.justificativa,
    protocolo: retorno.protocolo,
    xmlRetorno: retorno.xmlRetorno,
    status: retorno.sucesso ? "inutilizada" : "erro",
    ambiente: body.ambiente ?? "homologacao",
    userId,
  }).returning();

  return c.json({ ...retorno, registro: reg });
})

// ── Download XML ──────────────────────────────────────────────────────────────
.get("/:id/xml", async (c) => {
  const id = Number(c.req.param("id"));
  const tipo = c.req.query("tipo") ?? "autorizado"; // autorizado | enviado | cancelamento
  const [nfe] = await db.select().from(nfeEmitidas).where(eq(nfeEmitidas.id, id));
  if (!nfe) return c.json({ error: "NF-e não encontrada" }, 404);

  const xml = tipo === "cancelamento" ? nfe.xmlCancelamento :
               tipo === "enviado" ? nfe.xmlEnviado :
               nfe.xmlAutorizado;

  if (!xml) return c.json({ error: "XML não disponível" }, 404);

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml",
      "Content-Disposition": `attachment; filename="NF-e_${nfe.chaveAcesso ?? nfe.numero}_${tipo}.xml"`,
    },
  });
})

// ── Gerar retorno simbólico a partir de NF de entrada ────────────────────────
.post("/gerar-retorno-simbolico/:nfeOrigemId", async (c) => {
  const nfeOrigemId = Number(c.req.param("nfeOrigemId"));
  const body = await c.req.json() as any;
  const userId = c.req.header("x-user-id") ?? "system";

  // Busca NF de origem (importada)
  const { nfes, nfeItens } = await import("../database/schema");
  const [nfeOrigem] = await db.select().from(nfes).where(eq(nfes.id, nfeOrigemId));
  if (!nfeOrigem) return c.json({ error: "NF-e de origem não encontrada" }, 404);

  const itensOrigem = await db.select().from(nfeItens).where(eq(nfeItens.nfeId, nfeOrigemId));

  // Determina CFOP (intraestadual SP→SP = 5.949, inter = 6.949)
  const cfop = body.ufDestino === "SP" ? "5.949" : "6.949";

  // Próxima série
  const [serie] = await db.select().from(seriesNfe).where(
    and(
      eq(seriesNfe.cnpjEmitente, body.emitenteCnpj),
      eq(seriesNfe.serie, body.serie ?? "001"),
      eq(seriesNfe.ambiente, body.ambiente ?? "homologacao")
    )
  );
  if (!serie) return c.json({ error: "Série não cadastrada" }, 400);

  const numero = String(serie.ultimoNumero + 1);
  const valorTotal = itensOrigem.reduce((s, i) => s + (i.valorTotal ?? 0), 0);

  // Cria NF-e de retorno simbólico
  const [nfeRetorno] = await db.insert(nfeEmitidas).values({
    depositanteId: nfeOrigem.depositanteId,
    numero,
    serie: serie.serie,
    ambiente: body.ambiente ?? "homologacao",
    tipoOperacao: "retorno_simbolico",
    cfop,
    naturezaOperacao: "Retorno Simbólico de Mercadoria — Operação 3PL",
    emitenteCnpj: body.emitenteCnpj,
    emitenteRazao: body.emitenteRazao,
    emitenteEndereco: body.emitenteEndereco,
    emitenteUf: "SP",
    emitenteIe: body.emitenteIe,
    destinatarioCnpj: nfeOrigem.emitenteCnpj ?? "",
    destinatarioRazao: nfeOrigem.emitenteNome ?? "",
    destinatarioUf: body.ufDestino ?? "SP",
    valorProdutos: valorTotal,
    valorFrete: 0,
    valorTotal,
    modalidadeFrete: "9",
    nfeOrigemId,
    observacao: `Retorno simbólico referente à NF-e ${nfeOrigem.numero} — Chave: ${nfeOrigem.chaveAcesso}`,
    status: "rascunho",
    userId,
  }).returning();

  // Cria itens espelhados da NF de origem
  if (itensOrigem.length) {
    await db.insert(nfeEmitidaItens).values(
      itensOrigem.map((item, idx) => ({
        nfeEmitidaId: nfeRetorno.id,
        numeroItem: idx + 1,
        produtoId: item.produtoId ?? undefined,
        codigo: item.codigo,
        descricao: item.descricao,
        ncm: item.ncm ?? "99999999",
        cfop,
        unidade: item.unidade ?? "UN",
        ean: item.ean ?? undefined,
        quantidade: item.quantidade,
        valorUnitario: item.valorUnitario ?? 0,
        valorTotal: item.valorTotal ?? 0,
        cstIcms: "041",
        origemMercadoria: "0",
      }))
    );
  }

  // Cria vínculo
  await db.insert(vinculosRetorno).values({
    depositanteId: nfeOrigem.depositanteId,
    nfeRemessaId: nfeOrigemId,
    nfeRetornoId: nfeRetorno.id,
    statusCiclo: "pendente",
    userId,
  });

  return c.json({ nfeRetorno, mensagem: "NF-e de retorno simbólico criada como rascunho. Revise e emita." }, 201);
});

