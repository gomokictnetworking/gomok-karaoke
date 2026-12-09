/**
 * DEVELOPMENT ONLY. Drops and recreates the public schema, then re-runs
 * migrations. Never run this against a venue's live database - it deletes
 * every request, queue entry, and history row permanently.
 */
import "dotenv/config";
import { Client } from "pg";
import { env } from "../env";
import { isProduction } from "../env";

async function main() {
  if (isProduction) {
    console.error("Refusing to reset the database while NODE_ENV=production.");
    process.exit(1);
  }
  const client = new Client({ connectionString: env.databaseUrl });
  await client.connect();
  console.log("Dropping and recreating the public schema...");
  await client.query("drop schema public cascade; create schema public;");
  await client.end();
  console.log("Done. Run `npm run db:migrate` and `npm run db:seed` next.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
