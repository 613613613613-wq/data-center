/**
 * Apply lib/db/migrations/*.sql in order against DATABASE_URL.
 * Idempotent — every CREATE uses IF NOT EXISTS.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL not set. Aborting migration.");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });
  const dir = join(process.cwd(), "lib", "db", "migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    console.log(`→ applying ${f}`);
    await sql.unsafe(text);
    console.log(`  ✓ ${f} done`);
  }

  await sql.end();
  console.log("Migrations complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
