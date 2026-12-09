var require_tables_routes = __commonJS({
  "../server/dist/routes/tables.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.tablesRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var tableService_1 = require_tableService();
    var errorHandler_12 = require_errorHandler();
    var middleware_1 = require_middleware();
    var errors_1 = require_errors();
    exports2.tablesRoutes = (0, express_12.Router)();
    var ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
    exports2.tablesRoutes.get("/", (0, middleware_1.requireAuth)(...ADMIN_ROLES, "OPERATOR", "STAFF"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ tables: await tableService_1.tableService.list(req.venue.id) });
    }));
    var createTableSchema = zod_1.z.object({ label: zod_1.z.string().min(1).max(60), code: zod_1.z.string().min(1).max(30) });
    exports2.tablesRoutes.post("/", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createTableSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid table");
      res.status(201).json(await tableService_1.tableService.create(req.venue.id, parsed.data.label, parsed.data.code));
    }));
    exports2.tablesRoutes.patch("/:id/active", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const isActive = Boolean(req.body?.isActive);
      res.json(await tableService_1.tableService.setActive(req.venue.id, req.params.id, isActive));
    }));
    exports2.tablesRoutes.get("/:id/qr", (0, middleware_1.requireAuth)(...ADMIN_ROLES, "OPERATOR"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const baseUrl = req.query.baseUrl || `${req.protocol}://${req.get("host")}`.replace(/:\d+$/, ":3000");
      const dataUrl = await tableService_1.tableService.qrCodeDataUrl(req.venue.id, req.params.id, baseUrl);
      res.json({ dataUrl });
    }));
  }
});

