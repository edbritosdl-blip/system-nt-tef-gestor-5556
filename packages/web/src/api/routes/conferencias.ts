import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

export const conferenciasRoutes = new Hono()
  .use(requireAuth)

  // ─── Listar conferências — SEM filtro por depositante ────────────────────
  .get("/", async (c) => {
    const status = c.req.query("status");

    let rows: any[] = [];
    try {
      const whereParts: string[] = [];
      if (status) whereParts.push(`ce.status = '${status}'`);
      const where = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

      const result = await db.run(sql.raw(`
        SELECT ce.*, n.numero as nfe_numero, n.serie as nfe_serie,
               n.emitente_nome, n.valor_total, n.cfop
        FROM conferencias_entrada ce
        LEFT JOIN nfes n ON n.id = ce.nfe_id
        ${where}
        ORDER BY ce.created_at DESC LIMIT 200
      `));
      rows = (result as any).rows ?? [];
    } catch {
      rows = [];
    }
    return c.json({ conferencias: rows }, 200);
  })

  // ─── Detalhe de uma conferência ───────────────────────────────────────────
  .get("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    let conf: any = null;
    let itens: any[] = [];
    try {
      const cr = await db.run(sql.raw(`
        SELECT ce.*, n.numero as nfe_numero, n.serie as nfe_serie,
               n.emitente_nome, n.valor_total, n.cfop
        FROM conferencias_entrada ce
        LEFT JOIN nfes n ON n.id = ce.nfe_id
        WHERE ce.id = ${id}
      `));
      conf = ((cr as any).rows ?? [])[0] ?? null;
      const ir = await db.run(sql.raw(`SELECT * FROM conferencia_itens WHERE conferencia_id = ${id} ORDER BY id`));
      itens = (ir as any).rows ?? [];
    } catch { /* empty */ }
    if (!conf) return c.json({ message: "Conferência não encontrada" }, 404);
    return c.json({ conferencia: conf, itens }, 200);
  })

  // ─── Iniciar conferência de entrada ───────────────────────────────────────
  .post("/iniciar", async (c) => {
    const { nfeId, depositanteId, userId } = await c.req.json();
    if (!nfeId || !depositanteId || !userId)
      return c.json({ message: "nfeId, depositanteId e userId obrigatórios" }, 400);

    // Verificar se já existe conferência em aberto para esta NF
    try {
      const existing = await db.run(sql.raw(`
        SELECT id FROM conferencias_entrada
        WHERE nfe_id = ${nfeId} AND status = 'em_conferencia'
        LIMIT 1
      `));
      const rows = (existing as any).rows ?? [];
      if (rows.length > 0) {
        // Retorna a conferência existente com seus itens
        const confId = rows[0].id;
        const cr = await db.run(sql.raw(`
          SELECT ce.*, n.numero as nfe_numero, n.serie as nfe_serie, n.emitente_nome
          FROM conferencias_entrada ce
          LEFT JOIN nfes n ON n.id = ce.nfe_id
          WHERE ce.id = ${confId}
        `));
        const conf = ((cr as any).rows ?? [])[0];
        const ir = await db.run(sql.raw(`SELECT * FROM conferencia_itens WHERE conferencia_id = ${confId} ORDER BY id`));
        const itens = (ir as any).rows ?? [];
        return c.json({ conferencia: conf, itens, reaproveitada: true }, 200);
      }
    } catch { /* segue */ }

    // Buscar itens da NF
    let nfeItens: any[] = [];
    try {
      const ir = await db.run(sql.raw(`SELECT * FROM nfe_itens WHERE nfe_id = ${nfeId} ORDER BY id`));
      nfeItens = (ir as any).rows ?? [];
    } catch { /* empty */ }

    if (nfeItens.length === 0)
      return c.json({ message: "NF não possui itens cadastrados" }, 400);

    // Criar conferência
    const now = Math.floor(Date.now() / 1000);
    const cr = await db.run(sql.raw(`
      INSERT INTO conferencias_entrada (depositante_id, nfe_id, status, tem_divergencia, user_id, created_at, updated_at)
      VALUES (${depositanteId}, ${nfeId}, 'em_conferencia', 0, '${userId}', ${now}, ${now})
      RETURNING id
    `));
    const conferenciaId = ((cr as any).rows ?? [])[0]?.id;
    if (!conferenciaId) return c.json({ message: "Erro ao criar conferência" }, 500);

    // Criar itens da conferência
    const itens: any[] = [];
    for (const item of nfeItens) {
      await db.run(sql.raw(`
        INSERT INTO conferencia_itens (conferencia_id, nfe_item_id, codigo, descricao, ean, quantidade_nf, quantidade_conferida, quantidade_divergente, status, created_at)
        VALUES (${conferenciaId}, ${item.id}, '${(item.codigo ?? "").replace(/'/g, "''")}', '${(item.descricao ?? "").replace(/'/g, "''")}',
          '${(item.ean ?? "").replace(/'/g, "''")}', ${item.quantidade ?? 0}, 0, 0, 'pendente', ${now})
      `));
      itens.push({
        nfeItemId: item.id, codigo: item.codigo, descricao: item.descricao, ean: item.ean,
        quantidadeNf: item.quantidade, quantidadeConferida: 0, quantidadeDivergente: 0, status: "pendente",
      });
    }

    // Buscar conferência completa com join
    const confR = await db.run(sql.raw(`
      SELECT ce.*, n.numero as nfe_numero, n.serie as nfe_serie, n.emitente_nome
      FROM conferencias_entrada ce
      LEFT JOIN nfes n ON n.id = ce.nfe_id
      WHERE ce.id = ${conferenciaId}
    `));
    const conf = ((confR as any).rows ?? [])[0];
    const itensR = await db.run(sql.raw(`SELECT * FROM conferencia_itens WHERE conferencia_id = ${conferenciaId} ORDER BY id`));

    return c.json({ conferencia: conf, itens: (itensR as any).rows ?? [], reaproveitada: false }, 200);
  })

  // ─── Conferir item individual ─────────────────────────────────────────────
  .patch("/:id/item/:itemId", async (c) => {
    const conferenciaId = Number(c.req.param("id"));
    const itemId = Number(c.req.param("itemId"));
    const { quantidadeConferida } = await c.req.json();

    const qtd = Number(quantidadeConferida ?? 0);

    // Buscar item
    const ir = await db.run(sql.raw(`SELECT * FROM conferencia_itens WHERE id = ${itemId} AND conferencia_id = ${conferenciaId}`));
    const item = ((ir as any).rows ?? [])[0];
    if (!item) return c.json({ message: "Item não encontrado" }, 404);

    const qtdNf = Number(item.quantidade_nf ?? 0);
    const divergente = Math.abs(qtd - qtdNf);
    const status = Math.abs(qtd - qtdNf) < 0.001 ? "ok" : "divergente";
    const now = Math.floor(Date.now() / 1000);

    await db.run(sql.raw(`
      UPDATE conferencia_itens
      SET quantidade_conferida = ${qtd}, quantidade_divergente = ${divergente}, status = '${status}'
      WHERE id = ${itemId}
    `));

    return c.json({ item: { ...item, quantidadeConferida: qtd, quantidadeDivergente: divergente, status } }, 200);
  })

  // ─── Conferir todos (selecionar tudo) ────────────────────────────────────
  .post("/:id/conferir-tudo", async (c) => {
    const conferenciaId = Number(c.req.param("id"));
    const now = Math.floor(Date.now() / 1000);

    await db.run(sql.raw(`
      UPDATE conferencia_itens
      SET quantidade_conferida = quantidade_nf, quantidade_divergente = 0, status = 'ok'
      WHERE conferencia_id = ${conferenciaId}
    `));

    return c.json({ ok: true }, 200);
  })

  // ─── Finalizar conferência ────────────────────────────────────────────────
  .post("/:id/finalizar", async (c) => {
    const conferenciaId = Number(c.req.param("id"));
    const { userId, itens } = await c.req.json();
    const now = Math.floor(Date.now() / 1000);

    // Atualizar quantidades enviadas do frontend (se houver)
    if (Array.isArray(itens)) {
      for (const it of itens) {
        const qtd = Number(it.quantidadeConferida ?? 0);
        const qtdNf = Number(it.quantidadeNf ?? it.quantidade_nf ?? 0);
        const divergente = Math.abs(qtd - qtdNf);
        const status = divergente < 0.001 ? "ok" : "divergente";
        await db.run(sql.raw(`
          UPDATE conferencia_itens
          SET quantidade_conferida = ${qtd}, quantidade_divergente = ${divergente}, status = '${status}'
          WHERE id = ${it.id} AND conferencia_id = ${conferenciaId}
        `));
      }
    }

    // Buscar conferência
    const cr = await db.run(sql.raw(`SELECT * FROM conferencias_entrada WHERE id = ${conferenciaId}`));
    const conf = ((cr as any).rows ?? [])[0];
    if (!conf) return c.json({ message: "Conferência não encontrada" }, 404);

    // Buscar itens finais
    const ir = await db.run(sql.raw(`SELECT * FROM conferencia_itens WHERE conferencia_id = ${conferenciaId}`));
    const itensFinais: any[] = (ir as any).rows ?? [];

    const temDivergencia = itensFinais.some(i => i.status === "divergente");
    const statusConf = temDivergencia ? "divergente" : "processada";

    // Atualizar status conferência
    await db.run(sql.raw(`
      UPDATE conferencias_entrada
      SET status = '${statusConf}', tem_divergencia = ${temDivergencia ? 1 : 0}, concluido_em = ${now}, updated_at = ${now}
      WHERE id = ${conferenciaId}
    `));

    // Atualizar status NF
    await db.run(sql.raw(`UPDATE nfes SET status = 'processada' WHERE id = ${conf.nfe_id}`));

    // Atualizar estoque: entrada de quantidade conferida por item
    const nfeId = conf.nfe_id;
    const depositanteId = conf.depositante_id;

    for (const item of itensFinais) {
      const qtdConferida = Number(item.quantidade_conferida ?? 0);
      if (qtdConferida <= 0) continue;

      // Buscar produtoId pelo nfe_item_id → produto_id
      const niR = await db.run(sql.raw(`SELECT produto_id FROM nfe_itens WHERE id = ${item.nfe_item_id} LIMIT 1`));
      const produtoId = ((niR as any).rows ?? [])[0]?.produto_id;
      if (!produtoId) continue;

      const pR = await db.run(sql.raw(`SELECT * FROM produtos WHERE id = ${produtoId} LIMIT 1`));
      const produto = ((pR as any).rows ?? [])[0];
      if (!produto) continue;

      const anterior = Number(produto.estoque_atual ?? 0);
      const novo = anterior + qtdConferida;

      await db.run(sql.raw(`UPDATE produtos SET estoque_atual = ${novo}, updated_at = datetime('now') WHERE id = ${produtoId}`));
      await db.run(sql.raw(`
        INSERT INTO movimentacoes (depositante_id, produto_id, tipo, quantidade, quantidade_anterior, quantidade_pos, nfe_id, motivo, user_id, created_at)
        VALUES (${depositanteId}, ${produtoId}, 'entrada', ${qtdConferida}, ${anterior}, ${novo}, ${nfeId},
          'Conferência de entrada NF ${nfeId} — item ${(item.codigo ?? "").replace(/'/g, "''")}', '${userId}', ${now})
      `));
    }

    // Se divergência → criar devolução automática
    let devolucaoId: number | null = null;
    if (temDivergencia) {
      const devR = await db.run(sql.raw(`
        INSERT INTO devolucoes_divergencia (conferencia_id, nfe_id, depositante_id, status, user_id, created_at, updated_at)
        VALUES (${conferenciaId}, ${nfeId}, ${depositanteId}, 'pendente', '${userId}', ${now}, ${now})
        RETURNING id
      `));
      devolucaoId = ((devR as any).rows ?? [])[0]?.id;

      if (devolucaoId) {
        for (const item of itensFinais.filter(i => i.status === "divergente")) {
          await db.run(sql.raw(`
            INSERT INTO devolucao_divergencia_itens (devolucao_id, conferencia_item_id, codigo, descricao, quantidade_nf, quantidade_conferida, quantidade_divergente, created_at)
            VALUES (${devolucaoId}, ${item.id},
              '${(item.codigo ?? "").replace(/'/g, "''")}',
              '${(item.descricao ?? "").replace(/'/g, "''")}',
              ${item.quantidade_nf ?? 0}, ${item.quantidade_conferida ?? 0}, ${item.quantidade_divergente ?? 0}, ${now})
          `));
        }
      }
    }

    return c.json({
      conferenciaId,
      status: statusConf,
      temDivergencia,
      devolucaoId,
      estoquesAtualizados: itensFinais.filter(i => Number(i.quantidade_conferida) > 0).length,
    }, 200);
  })

  // ─── Listar devoluções por divergência — SEM filtro por depositante ────────
  .get("/devolucoes/pendentes", async (c) => {
    try {
      const r = await db.run(sql.raw(`
        SELECT dd.*, n.numero as nfe_numero, n.serie as nfe_serie,
               ce.status as conferencia_status
        FROM devolucoes_divergencia dd
        LEFT JOIN nfes n ON n.id = dd.nfe_id
        LEFT JOIN conferencias_entrada ce ON ce.id = dd.conferencia_id
        ORDER BY dd.created_at DESC LIMIT 200
      `));
      const devs = (r as any).rows ?? [];
      return c.json({ devolucoes: devs }, 200);
    } catch {
      return c.json({ devolucoes: [] }, 200);
    }
  })

  // ─── Detalhe devolução divergência ───────────────────────────────────────
  .get("/devolucoes/:id", async (c) => {
    const id = Number(c.req.param("id"));
    try {
      const dr = await db.run(sql.raw(`
        SELECT dd.*, n.numero as nfe_numero, n.serie as nfe_serie, n.emitente_nome
        FROM devolucoes_divergencia dd
        LEFT JOIN nfes n ON n.id = dd.nfe_id
        WHERE dd.id = ${id}
      `));
      const dev = ((dr as any).rows ?? [])[0];
      if (!dev) return c.json({ message: "Não encontrada" }, 404);
      const ir = await db.run(sql.raw(`SELECT * FROM devolucao_divergencia_itens WHERE devolucao_id = ${id} ORDER BY id`));
      return c.json({ devolucao: dev, itens: (ir as any).rows ?? [] }, 200);
    } catch {
      return c.json({ message: "Erro ao buscar devolução" }, 500);
    }
  })

  // ─── Atualizar/concluir devolução divergência ─────────────────────────────
  .patch("/devolucoes/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const { status, observacao, itens } = await c.req.json();
    const now = Math.floor(Date.now() / 1000);

    if (Array.isArray(itens)) {
      for (const it of itens) {
        const resolucao = it.resolucao ? `'${it.resolucao}'` : "NULL";
        const qtdRes = Number(it.quantidadeResolvida ?? 0);
        const obs = it.observacao ? `'${(it.observacao).replace(/'/g, "''")}'` : "NULL";
        await db.run(sql.raw(`
          UPDATE devolucao_divergencia_itens
          SET resolucao = ${resolucao}, quantidade_resolvida = ${qtdRes}, observacao = ${obs}
          WHERE id = ${it.id} AND devolucao_id = ${id}
        `));
      }
    }

    const novoStatus = status ?? "pendente";
    const obsVal = observacao ? `'${(observacao).replace(/'/g, "''")}'` : "NULL";
    await db.run(sql.raw(`
      UPDATE devolucoes_divergencia
      SET status = '${novoStatus}', observacao = ${obsVal}, updated_at = ${now}
      WHERE id = ${id}
    `));

    return c.json({ ok: true, status: novoStatus }, 200);
  });
