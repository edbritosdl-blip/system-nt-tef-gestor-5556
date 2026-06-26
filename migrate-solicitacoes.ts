import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  console.log("Criando tabelas de solicitações...");

  // Verificar se já existe
  const tables = await client.execute("SELECT name FROM sqlite_master WHERE type='table'");
  const tableNames = tables.rows.map((r: any) => r.name);

  if (!tableNames.includes("solicitacoes")) {
    await client.execute(`
      CREATE TABLE solicitacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        depositante_id INTEGER NOT NULL,
        tipo TEXT NOT NULL DEFAULT 'saida',
        status TEXT NOT NULL DEFAULT 'pendente',
        nfe_vinculada_id INTEGER,
        nfe_chave TEXT,
        nfe_numero TEXT,
        nfe_serie TEXT,
        observacao TEXT,
        solicitante TEXT,
        user_id TEXT NOT NULL,
        created_at INTEGER,
        updated_at INTEGER
      )
    `);
    console.log("✅ Tabela solicitacoes criada");
  } else {
    console.log("ℹ️  Tabela solicitacoes já existe");
  }

  if (!tableNames.includes("solicitacao_itens")) {
    await client.execute(`
      CREATE TABLE solicitacao_itens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        solicitacao_id INTEGER NOT NULL,
        produto_id INTEGER,
        codigo TEXT NOT NULL,
        descricao TEXT,
        quantidade REAL NOT NULL DEFAULT 0,
        quantidade_separada REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pendente'
      )
    `);
    console.log("✅ Tabela solicitacao_itens criada");
  } else {
    console.log("ℹ️  Tabela solicitacao_itens já existe");
  }

  await client.close();
  console.log("Migração concluída!");
}

main().catch(console.error);
