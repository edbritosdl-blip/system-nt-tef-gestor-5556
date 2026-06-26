/**
 * Migração: adiciona colunas de referência NF de entrada no retorno simbólico
 * nf_entrada_chave, nf_entrada_numero, nf_entrada_serie, nf_entrada_id
 * na tabela retornos_simbolicos_emitidos
 */
import { createClient } from "@libsql/client";

const client = createClient({
  url: "libsql://8da721b9-eb3d-4f60-8b27-4aa8756e6694-runable.aws-us-east-2.turso.io",
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function main() {
  const info = await client.execute("PRAGMA table_info(retornos_simbolicos_emitidos)");
  const cols = info.rows.map((r: any) => r.name as string);
  console.log("Colunas atuais em retornos_simbolicos_emitidos:", cols);

  const novasColunas: { col: string; def: string }[] = [
    { col: "nf_entrada_id",     def: "INTEGER" },
    { col: "nf_entrada_chave",  def: "TEXT" },
    { col: "nf_entrada_numero", def: "TEXT" },
    { col: "nf_entrada_serie",  def: "TEXT" },
    { col: "nf_entrada_razao",  def: "TEXT" },
    { col: "nf_entrada_cnpj",   def: "TEXT" },
  ];

  for (const { col, def } of novasColunas) {
    if (!cols.includes(col)) {
      await client.execute(`ALTER TABLE retornos_simbolicos_emitidos ADD COLUMN ${col} ${def}`);
      console.log(`✅ Coluna ${col} adicionada`);
    } else {
      console.log(`ℹ️  ${col} já existe`);
    }
  }

  await client.close();
  console.log("Migração retorno-ref-entrada concluída!");
}

main().catch(console.error);
