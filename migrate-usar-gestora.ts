import { createClient } from "@libsql/client";

const client = createClient({
  url: process.env.DATABASE_URL!,
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

async function migrate() {
  try {
    // Check if column already exists
    const info = await client.execute("PRAGMA table_info(depositantes)");
    const cols = info.rows.map((r: any) => r[1]);
    console.log("Current columns:", cols);

    if (cols.includes("usar_gestora_como_emitente")) {
      console.log("Column already exists, skipping.");
    } else {
      await client.execute(
        "ALTER TABLE depositantes ADD COLUMN usar_gestora_como_emitente INTEGER NOT NULL DEFAULT 1"
      );
      console.log("✅ Column usar_gestora_como_emitente added successfully.");
    }
  } catch (err) {
    console.error("Error:", err);
    process.exit(1);
  }
}

migrate();
