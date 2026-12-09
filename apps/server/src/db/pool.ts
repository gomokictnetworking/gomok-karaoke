import { Pool, PoolClient } from "pg";
import { env } from "../env";

// A single shared connection pool for the whole process. Using plain
// node-postgres (no native binary, no external CDN download at install
// time) keeps this dependency-light and squarely "local-first": a venue PC
// can `npm install` once with normal internet access and never needs to
// reach any third-party service again to run its own database.
export const pool = new Pool({ connectionString: env.databaseUrl });

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
