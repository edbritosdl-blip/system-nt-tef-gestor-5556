import { Hono } from "hono";
import { db } from "../database";
import * as schema from "../database/schema";
import { eq, ne } from "drizzle-orm";
import { requireAuth } from "../middleware/auth";

// Lista completa de módulos disponíveis no sistema
export const MODULOS_SISTEMA = [
  { key: "dashboard",     label: "Dashboard" },
  { key: "produtos",      label: "Produtos" },
  { key: "estoque",       label: "Estoque" },
  { key: "movimentacoes", label: "Movimentações" },
  { key: "nfe",           label: "NF-e / Importação XML" },
  { key: "inventario",    label: "Inventário" },
  { key: "ajustes",       label: "Ajustes de Estoque" },
  { key: "separacao",     label: "Separação" },
  { key: "separacao_xml", label: "Separação XML" },
  { key: "devolucao_nf",  label: "Devolução NF" },
  { key: "pedidos",       label: "Pedidos de Compra" },
  { key: "etiquetas",     label: "Etiquetas" },
  { key: "posicoes",      label: "Posições / Localização" },
  { key: "roteirizacao",  label: "Roteirização" },
  { key: "fiscal",        label: "Fiscal" },
  { key: "certificados",  label: "Certificados" },
  { key: "consulta",      label: "Consulta" },
  { key: "relatorios",    label: "Relatórios" },
  { key: "configuracoes", label: "Configurações (Depositantes / Usuários / Empresas)" },
  { key: "auditoria",     label: "Auditoria" },
];

export const perfisRoutes = new Hono()
  .use(requireAuth)

  // Listar todos os perfis + módulos disponíveis
  .get("/", async (c) => {
    const perfis = await db.select().from(schema.perfisAcesso);
    return c.json({ perfis, modulos: MODULOS_SISTEMA }, 200);
  })

  // Criar novo perfil customizado
  .post("/", async (c) => {
    const { nome, descricao, permissoes } = await c.req.json();
    if (!nome || !nome.trim()) return c.json({ error: "Nome do perfil é obrigatório" }, 400);

    // Não permitir sobrescrever perfis fixos pelo nome
    const fixados = ["admin"];
    if (fixados.includes(nome.toLowerCase().trim())) {
      return c.json({ error: "Não é permitido criar um perfil com o nome 'admin'" }, 400);
    }

    const [novo] = await db.insert(schema.perfisAcesso).values({
      nome: nome.trim().toLowerCase().replace(/\s+/g, "_"),
      descricao: descricao ?? null,
      permissoes: JSON.stringify(permissoes ?? []),
      fixo: false,
      updatedAt: new Date(),
    }).returning();

    return c.json({ perfil: novo }, 201);
  })

  // Atualizar perfil (não permite alterar admin)
  .put("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const { nome, descricao, permissoes } = await c.req.json();

    const [atual] = await db.select().from(schema.perfisAcesso).where(eq(schema.perfisAcesso.id, id));
    if (!atual) return c.json({ error: "Perfil não encontrado" }, 404);
    if (atual.fixo) return c.json({ error: "Perfil fixo não pode ser editado" }, 403);

    const [atualizado] = await db.update(schema.perfisAcesso)
      .set({
        nome: nome ? nome.trim().toLowerCase().replace(/\s+/g, "_") : atual.nome,
        descricao: descricao ?? atual.descricao,
        permissoes: JSON.stringify(permissoes ?? JSON.parse(atual.permissoes ?? "[]")),
        updatedAt: new Date(),
      })
      .where(eq(schema.perfisAcesso.id, id))
      .returning();

    return c.json({ perfil: atualizado }, 200);
  })

  // Excluir perfil (não permite admin, operador ou conferente base)
  .delete("/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [atual] = await db.select().from(schema.perfisAcesso).where(eq(schema.perfisAcesso.id, id));
    if (!atual) return c.json({ error: "Perfil não encontrado" }, 404);
    if (atual.fixo) return c.json({ error: "Perfil fixo não pode ser removido" }, 403);

    // Verificar se há usuários usando esse perfil
    const usandoPerfil = await db.select().from(schema.userProfiles)
      .where(eq(schema.userProfiles.role, atual.nome));
    if (usandoPerfil.length > 0) {
      return c.json({
        error: `Não é possível remover: ${usandoPerfil.length} usuário(s) usam esse perfil. Altere o perfil deles primeiro.`
      }, 409);
    }

    await db.delete(schema.perfisAcesso).where(eq(schema.perfisAcesso.id, id));
    return c.json({ ok: true }, 200);
  });
