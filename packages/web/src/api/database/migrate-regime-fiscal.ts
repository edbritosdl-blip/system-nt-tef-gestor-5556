import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  const info = await client.execute("PRAGMA table_info(depositantes)");
  const cols = info.rows.map((r: any) => r.name);
  console.log("Colunas atuais em depositantes:", cols);

  if (!cols.includes("regime_retorno_simbolico")) {
    await client.execute(
      "ALTER TABLE depositantes ADD COLUMN regime_retorno_simbolico TEXT NOT NULL DEFAULT 'fiscal'"
    );
    console.log("✅ Coluna regime_retorno_simbolico adicionada (padrão: 'fiscal')");
  } else {
    console.log("ℹ️  Coluna regime_retorno_simbolico já existe");
  }

  // Verifica coluna em retornos_simbolicos_emitidos para rastrear regime utilizado
  const infoRetornos = await client.execute("PRAGMA table_info(retornos_simbolicos_emitidos)");
  const colsRetornos = infoRetornos.rows.map((r: any) => r.name);

  if (!colsRetornos.includes("regime_utilizado")) {
    await client.execute(
      "ALTER TABLE retornos_simbolicos_emitidos ADD COLUMN regime_utilizado TEXT NOT NULL DEFAULT 'fiscal'"
    );
    console.log("✅ Coluna regime_utilizado adicionada em retornos_simbolicos_emitidos");
  } else {
    console.log("ℹ️  Coluna regime_utilizado já existe em retornos_simbolicos_emitidos");
  }

  console.log("✅ Migração regime fiscal concluída");
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
