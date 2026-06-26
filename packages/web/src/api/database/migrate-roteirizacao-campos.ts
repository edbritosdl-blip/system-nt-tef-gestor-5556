import { createClient } from "@libsql/client";

const client = createClient({
  url: process.env.DATABASE_URL ?? "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  const info = await client.execute("PRAGMA table_info(roteirizacao_paradas)");
  const cols = info.rows.map((r: any) => r.name as string);
  console.log("Colunas atuais em roteirizacao_paradas:", cols);

  const novasColunas: { col: string; def: string }[] = [
    { col: "complemento",         def: "TEXT" },
    { col: "pais",                def: "TEXT DEFAULT 'Brasil'" },
    { col: "numero_pedido",       def: "TEXT" },
    { col: "volume_m3",           def: "REAL DEFAULT 0" },
    { col: "valor_rs",            def: "REAL DEFAULT 0" },
    { col: "tempo_atendimento",   def: "INTEGER DEFAULT 15" },   // minutos
    { col: "janela2_inicio",      def: "TEXT" },
    { col: "janela2_fim",         def: "TEXT" },
    { col: "janela3_inicio",      def: "TEXT" },
    { col: "janela3_fim",         def: "TEXT" },
    { col: "veiculos_proibidos",  def: "TEXT" },
    { col: "veiculos_permitidos", def: "TEXT" },
    { col: "caracteristicas",     def: "TEXT" },
    { col: "email",               def: "TEXT" },
    { col: "depositante",         def: "TEXT" },
    { col: "transportador",       def: "TEXT" },
    { col: "info_adicional1",     def: "TEXT" },
    { col: "info_adicional2",     def: "TEXT" },
    { col: "regiao",              def: "TEXT" },
    { col: "latitude",            def: "REAL" },
    { col: "longitude",           def: "REAL" },
  ];

  for (const { col, def } of novasColunas) {
    if (!cols.includes(col)) {
      await client.execute(`ALTER TABLE roteirizacao_paradas ADD COLUMN ${col} ${def}`);
      console.log(`✅ Coluna ${col} adicionada`);
    } else {
      console.log(`ℹ️  ${col} já existe`);
    }
  }

  await client.close();
  console.log("Migração roteirizacao_paradas concluída!");
}

main().catch(console.error);
