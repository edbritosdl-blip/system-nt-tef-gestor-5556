import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  // Verificar colunas atuais
  const info = await client.execute("PRAGMA table_info(depositantes)");
  const cols = info.rows.map((r: any) => r.name);
  console.log("Colunas atuais:", cols);

  if (!cols.includes("usar_gestora_como_emitente")) {
    await client.execute(
      "ALTER TABLE depositantes ADD COLUMN usar_gestora_como_emitente INTEGER NOT NULL DEFAULT 1"
    );
    console.log("✅ Coluna usar_gestora_como_emitente adicionada");
  } else {
    console.log("ℹ️  Coluna usar_gestora_como_emitente já existe");
  }

  if (!cols.includes("empresa_gestora_id")) {
    await client.execute(
      "ALTER TABLE depositantes ADD COLUMN empresa_gestora_id INTEGER"
    );
    console.log("✅ Coluna empresa_gestora_id adicionada");
  } else {
    console.log("ℹ️  Coluna empresa_gestora_id já existe");
  }

  await client.close();
}

main().catch(console.error);
