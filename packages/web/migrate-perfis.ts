import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

// Permissões padrão para perfis pré-existentes
const TODAS_PERMISSOES = [
  "dashboard","produtos","estoque","movimentacoes","nfe","inventario",
  "ajustes","separacao","separacao_xml","devolucao_nf","pedidos",
  "etiquetas","posicoes","roteirizacao","fiscal","certificados",
  "consulta","relatorios","configuracoes","auditoria"
];

const OPERADOR_PERMISSOES = [
  "dashboard","produtos","estoque","movimentacoes","nfe","separacao",
  "separacao_xml","devolucao_nf","etiquetas","posicoes","consulta"
];

const CONFERENTE_PERMISSOES = [
  "dashboard","estoque","separacao","separacao_xml","etiquetas","posicoes","consulta"
];

async function main() {
  // Criar tabela perfis_acesso
  await client.execute(`
    CREATE TABLE IF NOT EXISTS perfis_acesso (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      descricao TEXT,
      permissoes TEXT NOT NULL DEFAULT '[]',
      fixo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER,
      updated_at INTEGER
    )
  `);
  console.log("✅ Tabela perfis_acesso criada/verificada");

  // Inserir perfis padrão se não existirem
  const agora = Date.now();

  const perfis = [
    {
      nome: "admin",
      descricao: "Administrador — acesso total ao sistema",
      permissoes: JSON.stringify(TODAS_PERMISSOES),
      fixo: 1,
    },
    {
      nome: "operador",
      descricao: "Operador — acesso operacional ao dia a dia",
      permissoes: JSON.stringify(OPERADOR_PERMISSOES),
      fixo: 0,
    },
    {
      nome: "conferente",
      descricao: "Conferente — acesso restrito à conferência e separação",
      permissoes: JSON.stringify(CONFERENTE_PERMISSOES),
      fixo: 0,
    },
  ];

  for (const p of perfis) {
    const existing = await client.execute({
      sql: "SELECT id FROM perfis_acesso WHERE nome = ?",
      args: [p.nome],
    });
    if (existing.rows.length === 0) {
      await client.execute({
        sql: "INSERT INTO perfis_acesso (nome, descricao, permissoes, fixo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: [p.nome, p.descricao, p.permissoes, p.fixo, agora, agora],
      });
      console.log(`✅ Perfil '${p.nome}' criado`);
    } else {
      console.log(`ℹ️  Perfil '${p.nome}' já existe`);
    }
  }

  await client.close();
  console.log("✅ Migration de perfis concluída");
}

main().catch(console.error);
