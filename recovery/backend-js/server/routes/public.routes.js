var require_public_routes = __commonJS({
  "../server/dist/routes/public.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.publicRoutes = void 0;
    var express_12 = require_express2();
    var pool_12 = require_pool();
    var errorHandler_12 = require_errorHandler();
    var songService_1 = require_songService();
    var versionService_1 = require_versionService();
    var acceptanceService_1 = require_acceptanceService();
    var requestStationService_1 = require_requestStationService();
    var validation_1 = require_validation2();
    var rateLimit_12 = require_rateLimit();
    exports2.publicRoutes = (0, express_12.Router)();
    exports2.publicRoutes.get("/venue", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const v = req.venue;
      res.json({
        id: v.id,
        slug: v.slug,
        name: v.name
        // primaryColor/accentColor/logoUrl are fetched via /display too; kept
        // minimal here since the customer page doesn't need full branding.
      });
    }));
    exports2.publicRoutes.get("/discovery", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await songService_1.songService.discoverySections(req.venue.tenantId, req.venue.id, 12, req.venue.hideExplicitContent));
    }));
    exports2.publicRoutes.get("/songs/:id/versions", (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ versions: await versionService_1.versionService.listForSong(req.params.id) });
    }));
    exports2.publicRoutes.get("/request-settings", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const rules = await acceptanceService_1.acceptanceService.getRules(req.venue.id);
      res.json({ customerVersionChoiceEnabled: rules.customerVersionChoiceEnabled });
    }));
    exports2.publicRoutes.get("/request-stations", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ stations: await requestStationService_1.requestStationService.list(req.venue.id) });
    }));
    exports2.publicRoutes.get("/tables", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query("select label, code from tables where venue_id = $1 and is_active = true order by label asc", [
        req.venue.id
      ]);
      res.json({ tables: rows });
    }));
    exports2.publicRoutes.get("/table", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const code = typeof req.query.code === "string" ? req.query.code : "";
      if (!code)
        return res.json({ table: null });
      const { rows } = await pool_12.pool.query("select label, code from tables where venue_id = $1 and code = $2 and is_active = true", [
        req.venue.id,
        code
      ]);
      res.json({ table: rows[0] ? { label: rows[0].label, code: rows[0].code } : null });
    }));
  }
});

