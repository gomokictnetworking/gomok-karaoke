var __importDefault = exports && exports.__importDefault || function(mod) {
  return mod && mod.__esModule ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
var express_1 = __importDefault(require_express2());
var node_http_1 = __importDefault(require("node:http"));
var cors_1 = __importDefault(require_lib3());
var cookie_parser_1 = __importDefault(require_cookie_parser());
var node_fs_1 = __importDefault(require("node:fs"));
var node_path_1 = __importDefault(require("node:path"));
var node_crypto_1 = __importDefault(require("node:crypto"));
var env_1 = require_env();
var logger_1 = require_logger();
var resolveVenue_1 = require_resolveVenue();
var errorHandler_1 = require_errorHandler();
var rateLimit_1 = require_rateLimit();
var io_1 = require_io();
var pool_1 = require_pool();
var public_routes_1 = require_public_routes();
var songs_routes_1 = require_songs_routes();
var requests_routes_1 = require_requests_routes();
var queue_routes_1 = require_queue_routes();
var tables_routes_1 = require_tables_routes();
var auth_routes_1 = require_auth_routes();
var admin_routes_1 = require_admin_routes();
var display_routes_1 = require_display_routes();
var customer_routes_1 = require_customer_routes();
var admin2a_routes_1 = require_admin2a_routes();
var public2a_routes_1 = require_public2a_routes();
var aiSeparationService_1 = require_aiSeparationService();
var fleetCheckinService_1 = require_fleetCheckinService();
node_fs_1.default.mkdirSync(env_1.env.mediaRoot, { recursive: true });
var app = (0, express_1.default)();
if (env_1.env.trustProxy)
  app.set("trust proxy", 1);
app.use((0, cors_1.default)({ origin: env_1.env.webOrigins, credentials: true }));
app.use((0, cookie_parser_1.default)());
app.use(express_1.default.json({ limit: "2mb" }));
app.get("/health", async (_req, res) => {
  const startedAt = Date.now();
  const dbCheck = await (async () => {
    const t0 = Date.now();
    try {
      await pool_1.pool.query("SELECT 1");
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
    }
  })();
  const mediaCheck = await (async () => {
    const t0 = Date.now();
    const probePath = node_path_1.default.join(env_1.env.mediaRoot, `.health-check-${node_crypto_1.default.randomUUID()}.tmp`);
    try {
      await node_fs_1.default.promises.writeFile(probePath, "ok");
      await node_fs_1.default.promises.unlink(probePath);
      return { ok: true, latencyMs: Date.now() - t0 };
    } catch (err) {
      return { ok: false, latencyMs: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
    }
  })();
  const ok = dbCheck.ok && mediaCheck.ok;
  res.status(ok ? 200 : 503).json({
    ok,
    time: (/* @__PURE__ */ new Date()).toISOString(),
    totalLatencyMs: Date.now() - startedAt,
    checks: { database: dbCheck, mediaRoot: mediaCheck }
  });
});
app.use("/media", express_1.default.static(env_1.env.mediaRoot, { acceptRanges: true, maxAge: "1d" }));
app.use("/api", rateLimit_1.globalApiLimiter);
app.use("/api/auth", resolveVenue_1.resolveVenue, auth_routes_1.authRoutes);
app.use("/api/public", resolveVenue_1.resolveVenue, public_routes_1.publicRoutes);
app.use("/api/songs", resolveVenue_1.resolveVenue, songs_routes_1.songsRoutes);
app.use("/api/requests", resolveVenue_1.resolveVenue, requests_routes_1.requestsRoutes);
app.use("/api/queue", resolveVenue_1.resolveVenue, queue_routes_1.queueRoutes);
app.use("/api/tables", resolveVenue_1.resolveVenue, tables_routes_1.tablesRoutes);
app.use("/api/admin", resolveVenue_1.resolveVenue, admin_routes_1.adminRoutes);
app.use("/api/display", resolveVenue_1.resolveVenue, display_routes_1.displayRoutes);
app.use("/api/customer", resolveVenue_1.resolveVenue, customer_routes_1.customerRoutes);
app.use("/api/admin", resolveVenue_1.resolveVenue, admin2a_routes_1.admin2aRoutes);
app.use("/api/public2a", public2a_routes_1.public2aRoutes);
app.use(errorHandler_1.notFoundHandler);
app.use(errorHandler_1.errorHandler);
var httpServer = node_http_1.default.createServer(app);
(0, io_1.initRealtime)(httpServer);
httpServer.listen(env_1.env.port, () => {
  logger_1.logger.info(`GOMOK Karaoke server listening on port ${env_1.env.port}`, {
    mediaRoot: env_1.env.mediaRoot,
    webOrigins: env_1.env.webOrigins
  });
  aiSeparationService_1.aiSeparationService.recoverOrphanedJobs().catch((err) => logger_1.logger.warn("ai job recovery failed", { error: String(err) }));
  fleetCheckinService_1.fleetCheckinService.start();
});
process.on("unhandledRejection", (reason) => {
  logger_1.logger.error("Unhandled promise rejection", { reason: String(reason) });
});
process.on("uncaughtException", (err) => {
  logger_1.logger.error("Uncaught exception", { error: err.stack ?? String(err) });
});
/*! Bundled license information:

depd/index.js:
  (*!
   * depd
   * Copyright(c) 2014-2018 Douglas Christopher Wilson
   * MIT Licensed
   *)

bytes/index.js:
  (*!
   * bytes
   * Copyright(c) 2012-2014 TJ Holowaychuk
   * Copyright(c) 2015 Jed Watson
   * MIT Licensed
   *)

content-type/index.js:
  (*!
   * content-type
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

statuses/index.js:
  (*!
   * statuses
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

toidentifier/index.js:
  (*!
   * toidentifier
   * Copyright(c) 2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

http-errors/index.js:
  (*!
   * http-errors
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

destroy/index.js:
  (*!
   * destroy
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2015-2022 Douglas Christopher Wilson
   * MIT Licensed
   *)

unpipe/index.js:
  (*!
   * unpipe
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

raw-body/index.js:
  (*!
   * raw-body
   * Copyright(c) 2013-2014 Jonathan Ong
   * Copyright(c) 2014-2022 Douglas Christopher Wilson
   * MIT Licensed
   *)

ee-first/index.js:
  (*!
   * ee-first
   * Copyright(c) 2014 Jonathan Ong
   * MIT Licensed
   *)

on-finished/index.js:
  (*!
   * on-finished
   * Copyright(c) 2013 Jonathan Ong
   * Copyright(c) 2014 Douglas Christopher Wilson
   * MIT Licensed
   *)

body-parser/lib/read.js:
body-parser/lib/types/raw.js:
body-parser/lib/types/text.js:
body-parser/index.js:
  (*!
   * body-parser
   * Copyright(c) 2014-2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

media-typer/index.js:
  (*!
   * media-typer
   * Copyright(c) 2014 Douglas Christopher Wilson
   * MIT Licensed
   *)

mime-db/index.js:
  (*!
   * mime-db
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2015-2022 Douglas Christopher Wilson
   * MIT Licensed
   *)

mime-types/index.js:
  (*!
   * mime-types
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

type-is/index.js:
  (*!
   * type-is
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2014-2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

body-parser/lib/types/json.js:
body-parser/lib/types/urlencoded.js:
  (*!
   * body-parser
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2014-2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

merge-descriptors/index.js:
  (*!
   * merge-descriptors
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

encodeurl/index.js:
  (*!
   * encodeurl
   * Copyright(c) 2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

escape-html/index.js:
  (*!
   * escape-html
   * Copyright(c) 2012-2013 TJ Holowaychuk
   * Copyright(c) 2015 Andreas Lubbe
   * Copyright(c) 2015 Tiancheng "Timothy" Gu
   * MIT Licensed
   *)

parseurl/index.js:
  (*!
   * parseurl
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2014-2017 Douglas Christopher Wilson
   * MIT Licensed
   *)

finalhandler/index.js:
  (*!
   * finalhandler
   * Copyright(c) 2014-2022 Douglas Christopher Wilson
   * MIT Licensed
   *)

express/lib/router/layer.js:
express/lib/router/route.js:
express/lib/router/index.js:
express/lib/middleware/init.js:
express/lib/middleware/query.js:
express/lib/view.js:
express/lib/application.js:
express/lib/request.js:
express/lib/express.js:
express/index.js:
  (*!
   * express
   * Copyright(c) 2009-2013 TJ Holowaychuk
   * Copyright(c) 2013 Roman Shtylman
   * Copyright(c) 2014-2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

methods/index.js:
  (*!
   * methods
   * Copyright(c) 2013-2014 TJ Holowaychuk
   * Copyright(c) 2015-2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

safe-buffer/index.js:
  (*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> *)

content-disposition/index.js:
  (*!
   * content-disposition
   * Copyright(c) 2014-2017 Douglas Christopher Wilson
   * MIT Licensed
   *)

etag/index.js:
  (*!
   * etag
   * Copyright(c) 2014-2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

fresh/index.js:
  (*!
   * fresh
   * Copyright(c) 2012 TJ Holowaychuk
   * Copyright(c) 2016-2017 Douglas Christopher Wilson
   * MIT Licensed
   *)

range-parser/index.js:
  (*!
   * range-parser
   * Copyright(c) 2012-2014 TJ Holowaychuk
   * Copyright(c) 2015-2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

send/index.js:
  (*!
   * send
   * Copyright(c) 2012 TJ Holowaychuk
   * Copyright(c) 2014-2022 Douglas Christopher Wilson
   * MIT Licensed
   *)

forwarded/index.js:
  (*!
   * forwarded
   * Copyright(c) 2014-2017 Douglas Christopher Wilson
   * MIT Licensed
   *)

proxy-addr/index.js:
  (*!
   * proxy-addr
   * Copyright(c) 2014-2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

express/lib/utils.js:
express/lib/response.js:
  (*!
   * express
   * Copyright(c) 2009-2013 TJ Holowaychuk
   * Copyright(c) 2014-2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

negotiator/index.js:
  (*!
   * negotiator
   * Copyright(c) 2012 Federico Romero
   * Copyright(c) 2012-2014 Isaac Z. Schlueter
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

accepts/index.js:
  (*!
   * accepts
   * Copyright(c) 2014 Jonathan Ong
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

cookie/index.js:
  (*!
   * cookie
   * Copyright(c) 2012-2014 Roman Shtylman
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

vary/index.js:
  (*!
   * vary
   * Copyright(c) 2014-2017 Douglas Christopher Wilson
   * MIT Licensed
   *)

serve-static/index.js:
  (*!
   * serve-static
   * Copyright(c) 2010 Sencha Inc.
   * Copyright(c) 2011 TJ Holowaychuk
   * Copyright(c) 2014-2016 Douglas Christopher Wilson
   * MIT Licensed
   *)

object-assign/index.js:
  (*
  object-assign
  (c) Sindre Sorhus
  @license MIT
  *)

cookie-parser/index.js:
  (*!
   * cookie-parser
   * Copyright(c) 2014 TJ Holowaychuk
   * Copyright(c) 2015 Douglas Christopher Wilson
   * MIT Licensed
   *)

engine.io/build/contrib/base64id.js:
base64id/lib/base64id.js:
  (*!
   * base64id v0.1.0
   *)

engine.io/build/parser-v3/utf8.js:
  (*! https://mths.be/utf8js v2.1.2 by @mathias *)

bcryptjs/dist/bcrypt.js:
  (**
   * @license bcrypt.js (c) 2013 Daniel Wirtz <dcode@dcode.io>
   * Released under the Apache License, Version 2.0
   * see: https://github.com/dcodeIO/bcrypt.js for details
   *)
*/
