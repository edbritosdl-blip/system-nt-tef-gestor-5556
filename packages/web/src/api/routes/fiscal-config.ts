/**
 * Configurações do Módulo Fiscal 3PL
 * GET  /api/fiscal-config/:cnpj   — busca config por CNPJ
 * PUT  /api/fiscal-config/:cnpj   — salva/atualiza config
 * GET  /api/fiscal-config         — lista todas configs
 */
import { Hono } from "hono";
import { db } from "../database";
import { configuracoesFiscais } from "../database/schema";
import { eq } from "drizzle-orm";

export const fiscalConfigRoutes = new Hono()

// Lista todas
.get("/", async (c) => {
  const lista = await db.select().from(configuracoesFiscais);
  return c.json(lista);
})

// Busca por CNPJ
.get("/:cnpj", async (c) => {
  const cnpj = c.req.param("cnpj");
  const [config] = await db
    .select()
    .from(configuracoesFiscais)
    .where(eq(configuracoesFiscais.cnpjEmitente, cnpj));

  // Retorna defaults se não existe ainda
  if (!config) {
    return c.json({
      cnpjEmitente: cnpj,
      retornoSimbolicoModo: "manual",
      retornoSimbolicoAutoEmitir: false,
      ambientePadrao: "homologacao",
      seriePadrao: "001",
      observacaoPadraoRetorno: "",
    });
  }
  return c.json(config);
})

// Upsert por CNPJ
.put("/:cnpj", async (c) => {
  const cnpj = c.req.param("cnpj");
  const body = await c.req.json() as any;
  const userId = c.req.header("x-user-id") ?? "system";

  const [existing] = await db
    .select()
    .from(configuracoesFiscais)
    .where(eq(configuracoesFiscais.cnpjEmitente, cnpj));

  if (existing) {
    const [updated] = await db
      .update(configuracoesFiscais)
      .set({
        retornoSimbolicoModo: body.retornoSimbolicoModo ?? existing.retornoSimbolicoModo,
        retornoSimbolicoAutoEmitir: body.retornoSimbolicoAutoEmitir ?? existing.retornoSimbolicoAutoEmitir,
        ambientePadrao: body.ambientePadrao ?? existing.ambientePadrao,
        seriePadrao: body.seriePadrao ?? existing.seriePadrao,
        observacaoPadraoRetorno: body.observacaoPadraoRetorno ?? existing.observacaoPadraoRetorno,
        updatedAt: new Date(),
        userId,
      })
      .where(eq(configuracoesFiscais.cnpjEmitente, cnpj))
      .returning();
    return c.json(updated);
  } else {
    const [created] = await db
      .insert(configuracoesFiscais)
      .values({
        cnpjEmitente: cnpj,
        retornoSimbolicoModo: body.retornoSimbolicoModo ?? "manual",
        retornoSimbolicoAutoEmitir: body.retornoSimbolicoAutoEmitir ?? false,
        ambientePadrao: body.ambientePadrao ?? "homologacao",
        seriePadrao: body.seriePadrao ?? "001",
        observacaoPadraoRetorno: body.observacaoPadraoRetorno ?? "",
        userId,
      })
      .returning();
    return c.json(created, 201);
  }
});
