/**
 * Importação de XMLs de NF de venda emitidas por depositantes
 * Gera guias de separação individuais por NF
 */
import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, inArray } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

// CFOPs aceitos como NF de saída/venda de depositante
// Carregados dinamicamente da tabela cfops_classificacao (direção = "saida")
async function getCfopsVenda(): Promise<Set<string>> {
  const rows = await db.select({ cfop: schema.cfopsClassificacao.cfop })
    .from(schema.cfopsClassificacao)
    .where(eq(schema.cfopsClassificacao.direcao, "saida"))
    .all();
  // Incluir formato com e sem ponto para compatibilidade
  const set = new Set<string>();
  for (const r of rows) {
    set.add(r.cfop.replace(/\./g, ""));   // "5102"
    set.add(r.cfop);                       // "5.102"
  }
  return set;
}

function normalizeCfop(cfop: string): string {
  return cfop.replace(/\./g, "").trim();
}

function getTag(xml: string, tag: string): string {
  const re = new RegExp(`<(?:[^:>]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[^:>]+:)?${tag}>`, "i");
  return (xml.match(re) || [])[1]?.trim() ?? "";
}

function parseXmlVenda(xmlContent: string) {
  const chaveMatch = xmlContent.match(/Id=["']NFe(\d{44})["']/);
  const chaveAcesso = chaveMatch ? chaveMatch[1] : null;
  const numero = getTag(xmlContent, "nNF");
  const serie = getTag(xmlContent, "serie");
  const dhEmi = getTag(xmlContent, "dhEmi") || getTag(xmlContent, "dEmi");
  const dataEmissao = dhEmi ? new Date(dhEmi) : null;

  const emitBlock = xmlContent.match(/<(?:[^:>]+:)?emit[\s\S]*?<\/(?:[^:>]+:)?emit>/)?.[0] ?? "";
  const emitenteCnpj = getTag(emitBlock, "CNPJ").replace(/\D/g, "");
  const emitenteNome = getTag(emitBlock, "xNome");

  const destBlock = xmlContent.match(/<(?:[^:>]+:)?dest[\s\S]*?<\/(?:[^:>]+:)?dest>/)?.[0] ?? "";
  const destinatarioCnpj = getTag(destBlock, "CNPJ").replace(/\D/g, "");
  const destinatarioNome = getTag(destBlock, "xNome");

  // Detectar CFOPs dos itens
  const detRe = /<(?:[^:>]+:)?det\s[^>]*>([\s\S]*?)<\/(?:[^:>]+:)?det>/g;
  const itemMatches = [...xmlContent.matchAll(detRe)];
  const cfopsEncontrados = new Set<string>();

  const itens = itemMatches.map((m: RegExpMatchArray) => {
    const content = m[1];
    const codigo = getTag(content, "cProd");
    const descricao = getTag(content, "xProd");
    const eanRaw = getTag(content, "cEAN");
    const ean = (eanRaw && eanRaw !== "SEM GTIN" && eanRaw !== "000000000000000") ? eanRaw : null;
    const ncm = getTag(content, "NCM");
    const cfopItem = getTag(content, "CFOP");
    const quantidade = parseFloat(getTag(content, "qCom") || "0");
    const unidade = getTag(content, "uCom") || "UN";
    const valorUnitario = parseFloat(getTag(content, "vUnCom") || "0");
    const valorTotal = parseFloat(getTag(content, "vProd") || "0");

    if (cfopItem) cfopsEncontrados.add(normalizeCfop(cfopItem));

    return { codigo, descricao, ean, ncm, cfop: cfopItem, quantidade, unidade, valorUnitario, valorTotal };
  });

  // Verificar se algum CFOP é de venda (validado depois com Set dinâmico)
  const cfopsValidos: string[] = [];  // preenchido após parseXmlVenda
  const cfopInvalido = false;         // reavaliado após parseXmlVenda

  const icmsBlock = xmlContent.match(/<(?:[^:>]+:)?ICMSTot[\s\S]*?<\/(?:[^:>]+:)?ICMSTot>/)?.[0] ?? "";
  const valorTotal = parseFloat(getTag(icmsBlock, "vNF") || getTag(xmlContent, "vNF") || "0");

  return {
    chaveAcesso,
    numero,
    serie,
    dataEmissao,
    emitenteCnpj,
    emitenteNome,
    destinatarioCnpj,
    destinatarioNome,
    cfopsEncontrados: [...cfopsEncontrados],
    cfopsValidos,
    cfopInvalido,
    itens,
    valorTotal,
  };
}

export const separacoesXmlRoutes = new Hono()
  .use(requireAuth)

  // ── Preview: parseia XMLs sem salvar, retorna análise por arquivo ──
  .post("/preview", async (c) => {
    const body = await c.req.json() as { xmls: { nome: string; conteudo: string }[] };
    const { xmls } = body;

    if (!xmls?.length) return c.json({ message: "Nenhum XML enviado" }, 400);

    // Buscar todos os depositantes e CFOPs de saída dinamicamente
    const [depositantes, cfopsVenda] = await Promise.all([
      db.select().from(schema.depositantes),
      getCfopsVenda(),
    ]);

    const resultados = xmls.map((arq, idx) => {
      try {
        const parsed = parseXmlVenda(arq.conteudo);

        // Recalcular cfopsValidos com o Set dinâmico
        const cfopsValidos = parsed.cfopsEncontrados.filter(c => cfopsVenda.has(c));
        const cfopInvalido = cfopsValidos.length === 0 && parsed.cfopsEncontrados.length > 0;

        // Encontrar depositante pelo CNPJ do emitente
        const cnpjLimpo = parsed.emitenteCnpj.replace(/\D/g, "");
        const depositante = depositantes.find(d => d.cnpj.replace(/\D/g, "") === cnpjLimpo);

        const avisos: string[] = [];
        if (!parsed.chaveAcesso) avisos.push("Chave de acesso não encontrada");
        if (cfopInvalido) avisos.push(`CFOPs ${parsed.cfopsEncontrados.join(", ")} não são de venda`);
        if (!depositante) avisos.push(`Emitente CNPJ ${parsed.emitenteCnpj} não encontrado nos depositantes`);

        return {
          idx,
          nome: arq.nome,
          status: avisos.length === 0 ? "ok" : "aviso",
          avisos,
          chaveAcesso: parsed.chaveAcesso,
          numero: parsed.numero,
          serie: parsed.serie,
          dataEmissao: parsed.dataEmissao,
          emitenteCnpj: parsed.emitenteCnpj,
          emitenteNome: parsed.emitenteNome,
          destinatarioCnpj: parsed.destinatarioCnpj,
          destinatarioNome: parsed.destinatarioNome,
          cfops: parsed.cfopsEncontrados,
          cfopsValidos,
          totalItens: parsed.itens.length,
          valorTotal: parsed.valorTotal,
          depositanteId: depositante?.id ?? null,
          depositanteNome: depositante?.razaoSocial ?? null,
          itens: parsed.itens,
        };
      } catch (e: any) {
        return {
          idx,
          nome: arq.nome,
          status: "erro",
          avisos: [`Erro ao parsear XML: ${e.message}`],
          chaveAcesso: null, numero: null, serie: null, dataEmissao: null,
          emitenteCnpj: null, emitenteNome: null, destinatarioCnpj: null, destinatarioNome: null,
          cfops: [], cfopsValidos: [], totalItens: 0, valorTotal: 0,
          depositanteId: null, depositanteNome: null, itens: [],
        };
      }
    });

    return c.json({ resultados }, 200);
  })

  // ── Confirmar: gera separações para os XMLs selecionados ──
  .post("/confirmar", async (c) => {
    const body = await c.req.json() as {
      xmls: {
        nome: string;
        conteudo: string;
        depositanteId: number;
        forcar?: boolean; // forçar mesmo com aviso
      }[];
      userId: string;
    };

    const { xmls, userId } = body;
    if (!xmls?.length) return c.json({ message: "Nenhum XML" }, 400);

    const criadas: any[] = [];
    const erros: any[] = [];

    for (const arq of xmls) {
      try {
        const parsed = parseXmlVenda(arq.conteudo);

        // Verificar se já existe separação com essa chave
        if (parsed.chaveAcesso) {
          const existente = await db.select().from(schema.separacoes)
            .where(eq(schema.separacoes.nfeOrigemChave, parsed.chaveAcesso));
          if (existente.length > 0 && !arq.forcar) {
            erros.push({ nome: arq.nome, motivo: `NF ${parsed.numero} já gerou separação #${existente[0].id}` });
            continue;
          }
        }

        // Criar separação
        const descricao = `NF ${parsed.numero || "?"} | ${parsed.emitenteNome || parsed.emitenteCnpj} | ${parsed.dataEmissao ? new Date(parsed.dataEmissao).toLocaleDateString("pt-BR") : "?"}`;

        const [sep] = await db.insert(schema.separacoes).values({
          depositanteId: arq.depositanteId,
          descricao,
          status: "aberta",
          origem: "xml_venda",
          nfeOrigemChave: parsed.chaveAcesso ?? undefined,
          depositanteOrigemCnpj: parsed.emitenteCnpj ?? undefined,
          nfeNumero: parsed.numero ?? undefined,
          nfeSerie: parsed.serie ?? undefined,
          emitenteNome: parsed.emitenteNome ?? undefined,
          userId,
        } as any).returning();

        // Buscar produtos do depositante para vincular produtoId
        const produtos = await db.select().from(schema.produtos)
          .where(eq(schema.produtos.depositanteId, arq.depositanteId));

        const itensParaInserir = parsed.itens.map(item => {
          const prod = produtos.find(p =>
            p.codigo === item.codigo ||
            (item.ean && p.ean === item.ean)
          );
          return {
            separacaoId: sep.id,
            produtoId: prod?.id ?? null,
            codigo: item.codigo,
            descricao: item.descricao,
            quantidadeSolicitada: item.quantidade,
            quantidadeSeparada: 0,
            status: "pendente",
          };
        });

        await db.insert(schema.separacaoItens).values(itensParaInserir as any);

        criadas.push({
          separacaoId: sep.id,
          nome: arq.nome,
          nfeNumero: parsed.numero,
          emitenteNome: parsed.emitenteNome,
          totalItens: parsed.itens.length,
        });

      } catch (e: any) {
        erros.push({ nome: arq.nome, motivo: e.message });
      }
    }

    return c.json({ criadas, erros, total: criadas.length }, 201);
  });
