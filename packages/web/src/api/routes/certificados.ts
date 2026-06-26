/**
 * Rotas de Certificados Digitais A1
 */
import { Hono } from "hono";
import { db } from "../database";
import { certificadosDigitais } from "../database/schema";
import { eq, and } from "drizzle-orm";
import { parseCertificadoPfx, verificarValidade } from "../lib/certificado";

export const certificadosRoutes = new Hono()

// Listar certificados
.get("/", async (c) => {
  const lista = await db
    .select({
      id: certificadosDigitais.id,
      depositanteId: certificadosDigitais.depositanteId,
      cnpjTitular: certificadosDigitais.cnpjTitular,
      razaoSocial: certificadosDigitais.razaoSocial,
      validade: certificadosDigitais.validade,
      serialNumber: certificadosDigitais.serialNumber,
      ativo: certificadosDigitais.ativo,
      createdAt: certificadosDigitais.createdAt,
    })
    .from(certificadosDigitais);
  return c.json(lista);
})

// Upload certificado
.post("/", async (c) => {
  const body = await c.req.json() as any;
  // body: { pfxBase64, senha, depositanteId? }

  let info;
  try {
    info = parseCertificadoPfx(body.pfxBase64, body.senha);
  } catch (e: any) {
    return c.json({ error: `Certificado inválido: ${e.message}` }, 400);
  }

  // Desativa certificados anteriores do mesmo CNPJ
  await db
    .update(certificadosDigitais)
    .set({ ativo: false })
    .where(eq(certificadosDigitais.cnpjTitular, info.cnpj));

  const [cert] = await db.insert(certificadosDigitais).values({
    depositanteId: body.depositanteId ?? null,
    cnpjTitular: info.cnpj,
    razaoSocial: info.razaoSocial,
    pfxBase64: body.pfxBase64,
    senha: body.senha,
    validade: info.validade,
    serialNumber: info.serialNumber,
    ativo: true,
  }).returning();

  // Não retorna pfxBase64 e senha
  const { pfxBase64: _, senha: __, ...semSegredos } = cert;
  return c.json(semSegredos, 201);
})

// Verificar validade
.get("/:id/validade", async (c) => {
  const id = Number(c.req.param("id"));
  const [cert] = await db.select().from(certificadosDigitais).where(eq(certificadosDigitais.id, id));
  if (!cert) return c.json({ error: "Certificado não encontrado" }, 404);

  try {
    const status = verificarValidade(cert.pfxBase64, cert.senha);
    return c.json(status);
  } catch (e: any) {
    return c.json({ error: e.message }, 500);
  }
})

// Deletar certificado
.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await db.delete(certificadosDigitais).where(eq(certificadosDigitais.id, id));
  return c.json({ ok: true });
});
