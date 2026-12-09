var require_pool = __commonJS({
  "../server/dist/db/pool.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.pool = void 0;
    exports2.withTransaction = withTransaction;
    var pg_1 = require_lib5();
    var env_12 = require_env();
    exports2.pool = new pg_1.Pool({ connectionString: env_12.env.databaseUrl });
    async function withTransaction(fn) {
      const client = await exports2.pool.connect();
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
  }
});

