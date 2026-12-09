/**
 * Minimal, dependency-free migration runner.
 *
 * Every file in src/db/migrations is applied in filename order exactly
 * once; applied filenames are tracked in a `_migrations` table. Migrations
 * are forward-only (no down scripts) - for a live nightlife system, rolling
 * a schema *back* under load is almost never the right move; instead we fix
 * forward with a new numbered migration. Safe to run repeatedly (already
 * applied files are skipped), so `npm run db:migrate` is the one command
 * you always run after pulling new code.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { env } from "../env";

const MIGRATIONS_DIR = path.join(__dirname, "migrations");

async function main() {
  const client = new Client({ connectionString: env.databaseUrl });
  await client.connect();

  await client.query(`
    create table if not exists _migrations (
      filename text primary key,
      applied_at timestamptz not null default now()
    );
  `);

  const applied = new Set(
    (await client.query<{ filename: string }>("select filename from _migrations")).rows.map((r) => r.filename)
  );

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  let ranAny = false;
  for (const file of files) {
    if (applied.has(file)) continue;
    ranAny = true;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    console.log(`Applying migration: ${file}`);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("insert into _migrations (filename) values ($1)", [file]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      console.error(`Migration ${file} failed - rolled back. No partial changes were committed.`);
      throw err;
    }
  }

  if (!ranAny) console.log("Database is already up to date - nothing to apply.");
  else console.log("All migrations applied successfully.");

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
