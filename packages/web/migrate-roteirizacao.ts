// Migration script for roteirização tables
// Run with: bun migrate-roteirizacao.ts

import { createClient } from "@libsql/client";

const client = createClient({
  url: process.env.DATABASE_URL!,
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function migrate() {
  console.log("Creating roteirização tables...");

  await client.execute(`
    CREATE TABLE IF NOT EXISTS veiculos_roteirizacao (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      depositante_id INTEGER,
      nome TEXT NOT NULL,
      placa TEXT,
      motorista TEXT,
      cnh_categoria TEXT DEFAULT 'B',
      capacidade_peso REAL DEFAULT 0,
      capacidade_volume REAL DEFAULT 0,
      jornada REAL DEFAULT 8,
      toxicologico INTEGER DEFAULT 0,
      ativo INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER
    )
  `);
  console.log("✓ veiculos_roteirizacao");

  await client.execute(`
    CREATE TABLE IF NOT EXISTS roteirizacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      depositante_id INTEGER,
      nome TEXT NOT NULL,
      data TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'rascunho',
      total_paradas INTEGER DEFAULT 0,
      total_peso REAL DEFAULT 0,
      total_volume REAL DEFAULT 0,
      observacao TEXT,
      user_id TEXT NOT NULL,
      created_at INTEGER,
      updated_at INTEGER
    )
  `);
  console.log("✓ roteirizacoes");

  await client.execute(`
    CREATE TABLE IF NOT EXISTS roteirizacao_rotas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      roteirizacao_id INTEGER NOT NULL,
      veiculo_id INTEGER,
      nome_veiculo TEXT,
      cor TEXT DEFAULT '#E87722',
      total_paradas INTEGER DEFAULT 0,
      total_peso REAL DEFAULT 0,
      total_volume REAL DEFAULT 0,
      distancia_estimada_km REAL DEFAULT 0,
      tempo_estimado_min INTEGER DEFAULT 0,
      horas_extras REAL DEFAULT 0,
      link_google_maps TEXT,
      created_at INTEGER
    )
  `);
  console.log("✓ roteirizacao_rotas");

  await client.execute(`
    CREATE TABLE IF NOT EXISTS roteirizacao_paradas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rota_id INTEGER NOT NULL,
      roteirizacao_id INTEGER NOT NULL,
      nfe_id INTEGER,
      ordem INTEGER NOT NULL DEFAULT 0,
      nome TEXT,
      cnpj_cpf TEXT,
      logradouro TEXT,
      numero TEXT,
      bairro TEXT,
      cidade TEXT,
      uf TEXT,
      cep TEXT,
      endereco_completo TEXT,
      lat REAL,
      lng REAL,
      geocodificado INTEGER DEFAULT 0,
      peso REAL DEFAULT 0,
      volume REAL DEFAULT 0,
      prioridade INTEGER DEFAULT 0,
      janela_inicio TEXT,
      janela_fim TEXT,
      status TEXT DEFAULT 'pendente',
      observacao TEXT,
      nfe_numero TEXT,
      created_at INTEGER
    )
  `);
  console.log("✓ roteirizacao_paradas");

  console.log("✅ All roteirização tables created successfully!");
  process.exit(0);
}

migrate().catch((e) => {
  console.error("Migration failed:", e);
  process.exit(1);
});
