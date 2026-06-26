import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, desc, asc } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const cfopsClassificacaoRoutes = new Hono()
  .use(requireAuth)

  // Listar todos os CFOPs
  .get("/", async (c) => {
    const rows = await db.select()
      .from(schema.cfopsClassificacao)
      .orderBy(asc(schema.cfopsClassificacao.cfop));
    return c.json({ cfops: rows }, 200);
  })

  // Buscar CFOP específico
  .get("/:cfop", async (c) => {
    const cfopParam = c.req.param("cfop");
    const normalized = cfopParam.includes(".") ? cfopParam : `${cfopParam.slice(0, 1)}.${cfopParam.slice(1)}`;
    const [row] = await db.select()
      .from(schema.cfopsClassificacao)
      .where(eq(schema.cfopsClassificacao.cfop, normalized));
    if (!row) return c.json({ message: "CFOP não encontrado" }, 404);
    return c.json({ cfop: row }, 200);
  })

  // Criar CFOP
  .post("/", async (c) => {
    const body = await c.req.json();
    const { cfop, descricao, direcao, ativo } = body;

    if (!cfop?.trim()) return c.json({ message: "CFOP obrigatório" }, 400);
    if (!descricao?.trim()) return c.json({ message: "Descrição obrigatória" }, 400);
    if (!["entrada", "saida", "saida_fiscal"].includes(direcao)) {
      return c.json({ message: "Direção inválida. Use: entrada, saida ou saida_fiscal" }, 400);
    }

    // Normalizar formato CFOP: "1102" → "1.102"
    const raw = cfop.replace(/\D/g, "");
    const normalized = raw.length >= 4 ? `${raw.slice(0, 1)}.${raw.slice(1)}` : cfop.trim();

    // Verificar duplicata
    const existing = await db.select()
      .from(schema.cfopsClassificacao)
      .where(eq(schema.cfopsClassificacao.cfop, normalized));
    if (existing.length > 0) {
      return c.json({ message: `CFOP ${normalized} já cadastrado` }, 409);
    }

    const [row] = await db.insert(schema.cfopsClassificacao).values({
      cfop: normalized,
      descricao: descricao.trim(),
      direcao,
      ativo: ativo !== false,
    }).returning();

    return c.json({ cfop: row }, 201);
  })

  // Atualizar CFOP
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const { cfop, descricao, direcao, ativo } = body;

    if (!cfop?.trim()) return c.json({ message: "CFOP obrigatório" }, 400);
    if (!descricao?.trim()) return c.json({ message: "Descrição obrigatória" }, 400);
    if (!["entrada", "saida", "saida_fiscal"].includes(direcao)) {
      return c.json({ message: "Direção inválida" }, 400);
    }

    const raw = cfop.replace(/\D/g, "");
    const normalized = raw.length >= 4 ? `${raw.slice(0, 1)}.${raw.slice(1)}` : cfop.trim();

    // Verificar conflito de CFOP duplicado (outro registro)
    const existing = await db.select()
      .from(schema.cfopsClassificacao)
      .where(eq(schema.cfopsClassificacao.cfop, normalized));
    if (existing.length > 0 && existing[0].id !== id) {
      return c.json({ message: `CFOP ${normalized} já existe em outro registro` }, 409);
    }

    const [updated] = await db.update(schema.cfopsClassificacao)
      .set({ cfop: normalized, descricao: descricao.trim(), direcao, ativo: ativo !== false })
      .where(eq(schema.cfopsClassificacao.id, id))
      .returning();

    if (!updated) return c.json({ message: "CFOP não encontrado" }, 404);
    return c.json({ cfop: updated }, 200);
  })

  // Alternar ativo/inativo
  .patch("/:id/toggle-ativo", async (c) => {
    const id = Number(c.req.param("id"));
    const [current] = await db.select()
      .from(schema.cfopsClassificacao)
      .where(eq(schema.cfopsClassificacao.id, id));
    if (!current) return c.json({ message: "CFOP não encontrado" }, 404);

    const [updated] = await db.update(schema.cfopsClassificacao)
      .set({ ativo: !current.ativo })
      .where(eq(schema.cfopsClassificacao.id, id))
      .returning();

    return c.json({ cfop: updated }, 200);
  })

  // Excluir CFOP
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [deleted] = await db.delete(schema.cfopsClassificacao)
      .where(eq(schema.cfopsClassificacao.id, id))
      .returning();
    if (!deleted) return c.json({ message: "CFOP não encontrado" }, 404);
    return c.json({ success: true }, 200);
  })

  // ─── Seed padrão — restaura / sincroniza a tabela com a lista oficial NT-TEF ─
  .post("/seed-padrao", async (c) => {
    const CFOPS_PADRAO = [
      { cfop: "5.102", descricao: "Venda comprada", direcao: "saida" },
      { cfop: "6.102", descricao: "Venda mercadorias adquiridas — outra UF", direcao: "saida" },
      { cfop: "5.113", descricao: "Venda mercadoria recebida consignação", direcao: "saida" },
      { cfop: "6.113", descricao: "Venda mercadoria recebida consignação — outra UF", direcao: "saida" },
      { cfop: "5.917", descricao: "Remessa em consignação mercantil", direcao: "saida" },
      { cfop: "6.917", descricao: "Remessa em consignação mercantil — outra UF", direcao: "saida" },
      { cfop: "5.910", descricao: "Remessa amostra grátis / demonstração", direcao: "saida" },
      { cfop: "6.910", descricao: "Remessa amostra grátis / demonstração — outra UF", direcao: "saida" },
      { cfop: "5.913", descricao: "Retorno de amostra / mostruário", direcao: "saida" },
      { cfop: "6.913", descricao: "Retorno de amostra / mostruário — outra UF", direcao: "saida" },
      { cfop: "1.102", descricao: "Compra para comercialização", direcao: "entrada" },
      { cfop: "2.102", descricao: "Compra para vendas — outra UF", direcao: "entrada" },
      { cfop: "1.113", descricao: "Entrada de mercadorias em consignação", direcao: "entrada" },
      { cfop: "2.113", descricao: "Entrada de mercadorias em consignação — outra UF", direcao: "entrada" },
      { cfop: "1.918", descricao: "Devolução de mercadoria consignada", direcao: "entrada" },
      { cfop: "2.918", descricao: "Devolução de mercadorias consignadas — outra UF", direcao: "entrada" },
      { cfop: "1.910", descricao: "Retorno de amostra / mostruário recebido", direcao: "entrada" },
      { cfop: "2.910", descricao: "Retorno de amostra / mostruário — outra UF", direcao: "entrada" },
      { cfop: "5.905", descricao: "Remessa para depósito fechado / armazém geral", direcao: "saida" },
      { cfop: "6.905", descricao: "Remessa para depósito fechado / armazém geral — outra UF", direcao: "saida" },
      { cfop: "5.949", descricao: "Remessa para operador logístico / 3PL", direcao: "saida" },
      { cfop: "6.949", descricao: "Remessa para operador logístico / 3PL — outra UF", direcao: "saida" },
      { cfop: "5.906", descricao: "Retorno físico, boa compra", direcao: "entrada" },
      { cfop: "6.906", descricao: "Retorno físico de boa qualidade — outra UF", direcao: "entrada" },
      { cfop: "5.907", descricao: "Retorno simbólico ao depositante — SP", direcao: "saida_fiscal" },
      { cfop: "1.905", descricao: "Entrada de mercadorias depósito fechado / armazém geral", direcao: "entrada" },
      { cfop: "2.905", descricao: "Entrada de mercadorias depósito fechado / armazém geral — outra UF", direcao: "entrada" },
      { cfop: "1.949", descricao: "Entrada de remessa operador logístico / 3PL", direcao: "entrada" },
      { cfop: "2.949", descricao: "Entrada remessa operador logístico / 3PL — outra UF", direcao: "entrada" },
      { cfop: "1.906", descricao: "Retorno físico de mercadorias ao estabelecimento", direcao: "entrada" },
      { cfop: "2.906", descricao: "Retorno físico de mercadoria — outra UF", direcao: "entrada" },
    ] as const;

    let inseridos = 0, atualizados = 0;

    for (const item of CFOPS_PADRAO) {
      const existing = await db.select({ id: schema.cfopsClassificacao.id })
        .from(schema.cfopsClassificacao)
        .where(eq(schema.cfopsClassificacao.cfop, item.cfop));

      if (existing.length > 0) {
        await db.update(schema.cfopsClassificacao)
          .set({ descricao: item.descricao, direcao: item.direcao, ativo: true })
          .where(eq(schema.cfopsClassificacao.cfop, item.cfop));
        atualizados++;
      } else {
        await db.insert(schema.cfopsClassificacao).values({
          cfop: item.cfop,
          descricao: item.descricao,
          direcao: item.direcao,
          ativo: true,
        });
        inseridos++;
      }
    }

    return c.json({ success: true, inseridos, atualizados, total: CFOPS_PADRAO.length }, 200);
  });
