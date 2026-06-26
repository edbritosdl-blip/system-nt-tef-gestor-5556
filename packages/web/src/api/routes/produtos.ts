import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, like, sql, or, desc, inArray } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const produtosRoutes = new Hono()
  .use(requireAuth)
  .get("/", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const search = c.req.query("search") ?? "";
    const rows = await db.select().from(schema.produtos)
      .where(
        depositanteId
          ? and(eq(schema.produtos.depositanteId, depositanteId), eq(schema.produtos.ativo, true))
          : eq(schema.produtos.ativo, true)
      )
      .orderBy(schema.produtos.descricao);
    const filtered = search
      ? rows.filter(p =>
          p.descricao.toLowerCase().includes(search.toLowerCase()) ||
          (p.codigo?.toLowerCase().includes(search.toLowerCase())) ||
          (p.ean?.includes(search))
        )
      : rows;
    return c.json({ produtos: filtered }, 200);
  })
  .get("/alertas", async (c) => {
    const depositanteId = Number(c.req.query("depositanteId") ?? 0);
    const rows = await db.select().from(schema.produtos)
      .where(eq(schema.produtos.ativo, true));
    const alertas = rows.filter(p =>
      (depositanteId ? p.depositanteId === depositanteId : true) &&
      p.estoqueMinimo !== null &&
      p.estoqueAtual !== null &&
      p.estoqueAtual! <= p.estoqueMinimo!
    );
    return c.json({ alertas }, 200);
  })
  .get("/consulta", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    const depositanteIdFilter = c.req.query("depositanteId") ? Number(c.req.query("depositanteId")) : null;
    if (!q) return c.json({ produto: null, todos: [], posicoes: [], depositante: null, movimentacoes: [] }, 200);

    const allProdutos = await db.select().from(schema.produtos).where(eq(schema.produtos.ativo, true));
    const ql = q.toLowerCase();

    // Encontra TODOS os produtos que casam com a busca (pode existir em múltiplos depositantes)
    const matches = allProdutos.filter(p =>
      p.codigo?.toLowerCase() === ql ||
      p.ean === q ||
      p.dun === q ||
      p.codigo?.toLowerCase().includes(ql) ||
      p.descricao.toLowerCase().includes(ql)
    );

    if (matches.length === 0) return c.json({ produto: null, todos: [], posicoes: [], depositante: null, movimentacoes: [] }, 200);

    // Se há mais de um resultado em depositantes diferentes, retorna lista para o frontend escolher
    const depIds = [...new Set(matches.map(p => p.depositanteId))];
    if (depIds.length > 1 && !depositanteIdFilter) {
      // Busca dados dos depositantes para montar a lista de seleção
      const depositantes = await db.select().from(schema.depositantes)
        .where(eq(schema.depositantes.ativo, true));
      const todos = matches.map(p => {
        const dep = depositantes.find(d => d.id === p.depositanteId) ?? null;
        return { produto: p, depositante: dep };
      });
      return c.json({ produto: null, todos, posicoes: [], depositante: null, movimentacoes: [] }, 200);
    }

    // Um único depositante ou filtro já aplicado — retorna resultado completo
    const produto = depositanteIdFilter
      ? (matches.find(p => p.depositanteId === depositanteIdFilter) ?? matches[0])
      : matches[0];

    const [depositante] = await db.select().from(schema.depositantes).where(eq(schema.depositantes.id, produto.depositanteId));
    const posicoes = await db.select().from(schema.posicoes).where(eq(schema.posicoes.produtoId, produto.id));
    const movs = await db.select().from(schema.movimentacoes)
      .where(eq(schema.movimentacoes.produtoId, produto.id))
      .orderBy(desc(schema.movimentacoes.createdAt))
      .limit(10);

    return c.json({ produto, todos: [], posicoes, depositante: depositante ?? null, movimentacoes: movs }, 200);
  })
  .post("/importar-excel", async (c) => {
    const body = await c.req.json();
    const { depositanteId, produtos } = body as { depositanteId: number; produtos: any[] };
    if (!depositanteId || !Array.isArray(produtos) || produtos.length === 0) {
      return c.json({ message: "Dados inválidos" }, 400);
    }
    let criados = 0;
    const erros: string[] = [];
    const duplicatas: string[] = [];

    // Cache de depositantes criados nesta importação para evitar duplicar
    const depositanteCache = new Map<string, number>();

    for (const p of produtos) {
      try {
        const codigo = String(p.codigo ?? "").trim();
        const descricao = String(p.descricao ?? "").trim();
        if (!codigo || !descricao) { erros.push(`Linha inválida: codigo/descricao obrigatórios`); continue; }

        // ─── Depositante: usar o do contexto, ou auto-criar se vier na planilha ───
        let depId = depositanteId;
        const nomeDepPlanilha = p.depositante ? String(p.depositante).trim() : "";
        if (nomeDepPlanilha) {
          // Verificar no cache desta importação
          if (depositanteCache.has(nomeDepPlanilha.toLowerCase())) {
            depId = depositanteCache.get(nomeDepPlanilha.toLowerCase())!;
          } else {
            // Buscar por razaoSocial ou nomeFantasia
            const todos = await db.select().from(schema.depositantes).where(eq(schema.depositantes.ativo, true));
            const encontrado = todos.find(d =>
              d.razaoSocial.toLowerCase() === nomeDepPlanilha.toLowerCase() ||
              (d.nomeFantasia ?? "").toLowerCase() === nomeDepPlanilha.toLowerCase()
            );
            if (encontrado) {
              depId = encontrado.id;
            } else {
              // Auto-criar depositante provisório
              const cnpjTemp = `TEMP-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
              const [novoDep] = await db.insert(schema.depositantes).values({
                cnpj: cnpjTemp,
                razaoSocial: nomeDepPlanilha,
                nomeFantasia: nomeDepPlanilha,
                incompleto: true,
              } as any).returning();
              depId = novoDep.id;
            }
            depositanteCache.set(nomeDepPlanilha.toLowerCase(), depId);
          }
        }

        const existing = await db.select().from(schema.produtos)
          .where(and(eq(schema.produtos.depositanteId, depId), eq(schema.produtos.codigo, codigo)));
        if (existing.length > 0) { duplicatas.push(codigo); continue; }

        const estoqueAtual = p.estoqueAtual !== undefined && p.estoqueAtual !== null && p.estoqueAtual !== "" ? Number(p.estoqueAtual) : 0;

        const [novoProduto] = await db.insert(schema.produtos).values({
          depositanteId: depId,
          codigo,
          descricao,
          ean: p.ean ? String(p.ean).trim() : null,
          dun: p.dun ? String(p.dun).trim() : null,
          ncm: p.ncm ? String(p.ncm).trim() : null,
          unidade: p.unidade ? String(p.unidade).trim() : "UN",
          precoCompra: p.precoCompra ? Number(p.precoCompra) : 0,
          precoVenda: p.precoVenda ? Number(p.precoVenda) : 0,
          estoqueAtual,
          estoqueMinimo: p.estoqueMinimo ? Number(p.estoqueMinimo) : 0,
          estoqueMaximo: p.estoqueMaximo ? Number(p.estoqueMaximo) : 0,
          categoria: p.categoria ? String(p.categoria).trim() : null,
          fornecedor: p.fornecedor ? String(p.fornecedor).trim() : null,
          colunaEstoque: p.colunaEstoque ? String(p.colunaEstoque).trim() : null,
        } as any).returning();

        // Cria movimentação de saldo inicial se estoqueAtual > 0
        if (estoqueAtual > 0 && novoProduto?.id) {
          await db.insert(schema.movimentacoes).values({
            depositanteId: depId,
            produtoId: novoProduto.id,
            tipo: "entrada",
            quantidade: estoqueAtual,
            quantidadeAnterior: 0,
            quantidadePos: estoqueAtual,
            valorUnitario: p.precoCompra ? Number(p.precoCompra) : 0,
            motivo: "saldo_inicial",
            observacao: "Saldo inicial importado via planilha",
            userId: (c.get("user") as any)?.id ?? "sistema",
          } as any);
        }

        criados++;
      } catch (e: any) {
        erros.push(String(e?.message ?? e));
      }
    }
    return c.json({ criados, erros, duplicatas }, 200);
  })
  .post("/", async (c) => {
    const body = await c.req.json();
    const [row] = await db.insert(schema.produtos).values(body).returning();
    return c.json({ produto: row }, 201);
  })
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [row] = await db.select().from(schema.produtos).where(eq(schema.produtos.id, id));
    if (!row) return c.json({ message: "Não encontrado" }, 404);
    return c.json({ produto: row }, 200);
  })
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const [row] = await db.update(schema.produtos).set({ ...body, updatedAt: new Date() }).where(eq(schema.produtos.id, id)).returning();
    return c.json({ produto: row }, 200);
  })
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    await db.update(schema.produtos).set({ ativo: false }).where(eq(schema.produtos.id, id));
    return c.json({ success: true }, 200);
  })
  // POST /:id/foto — update product photo (base64 data URL)
  .post("/:id/foto", async (c) => {
    const id = Number(c.req.param("id"));
    const body = await c.req.json();
    const { fotoUrl } = body as { fotoUrl: string };
    if (!fotoUrl) return c.json({ message: "fotoUrl é obrigatório" }, 400);
    const [row] = await db.update(schema.produtos)
      .set({ fotoUrl, updatedAt: new Date() })
      .where(eq(schema.produtos.id, id))
      .returning();
    if (!row) return c.json({ message: "Produto não encontrado" }, 404);
    return c.json({ produto: row }, 200);
  })

  // POST /bulk-delete — exclui produtos em lote por depositante (requer senha gerencial)
  .post("/bulk-delete", async (c) => {
    const SENHA_GERENCIAL = "080521Ma@";
    const body = await c.req.json() as { ids: number[]; depositanteId: number; senha: string };

    // Valida senha
    if (body.senha !== SENHA_GERENCIAL) {
      return c.json({ message: "Senha gerencial incorreta." }, 403);
    }
    if (!body.ids || body.ids.length === 0) {
      return c.json({ message: "Nenhum produto selecionado." }, 400);
    }
    if (!body.depositanteId) {
      return c.json({ message: "Depositante não informado." }, 400);
    }

    // Verifica que todos os IDs pertencem ao depositante informado (segurança)
    const produtos = await db
      .select({ id: schema.produtos.id })
      .from(schema.produtos)
      .where(and(
        inArray(schema.produtos.id, body.ids),
        eq(schema.produtos.depositanteId, body.depositanteId)
      ));

    const idsValidados = produtos.map(p => p.id);
    if (idsValidados.length === 0) {
      return c.json({ message: "Nenhum produto válido encontrado para este depositante." }, 400);
    }

    // Soft-delete (ativo = false) — preserva histórico
    await db
      .update(schema.produtos)
      .set({ ativo: false, updatedAt: new Date() })
      .where(inArray(schema.produtos.id, idsValidados));

    return c.json({ success: true, excluidos: idsValidados.length });
  });
