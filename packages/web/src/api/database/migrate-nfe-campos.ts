import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  const info = await client.execute("PRAGMA table_info(nfes)");
  const cols = info.rows.map((r: any) => r.name as string);
  console.log("Colunas atuais em nfes:", cols);

  const novasColunas: { col: string; def: string }[] = [
    { col: "emitente_endereco",      def: "TEXT" },
    { col: "emitente_municipio",     def: "TEXT" },
    { col: "emitente_uf",            def: "TEXT" },
    { col: "destinatario_endereco",  def: "TEXT" },
    { col: "destinatario_municipio", def: "TEXT" },
    { col: "destinatario_uf",        def: "TEXT" },
    { col: "destinatario_cep",       def: "TEXT" },
    { col: "transportadora_nome",    def: "TEXT" },
    { col: "transportadora_cnpj",    def: "TEXT" },
  ];

  for (const { col, def } of novasColunas) {
    if (!cols.includes(col)) {
      await client.execute(`ALTER TABLE nfes ADD COLUMN ${col} ${def}`);
      console.log(`✅ Coluna ${col} adicionada`);
    } else {
      console.log(`ℹ️  ${col} já existe`);
    }
  }

  await client.close();
  console.log("Migração concluída!");
}

main().catch(console.error);
