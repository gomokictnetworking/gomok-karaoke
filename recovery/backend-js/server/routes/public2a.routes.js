var require_public2a_routes = __commonJS({
  "../server/dist/routes/public2a.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.public2aRoutes = void 0;
    var express_12 = require_express2();
    var errorHandler_12 = require_errorHandler();
    var publicVenueService_1 = require_publicVenueService();
    var rateLimit_12 = require_rateLimit();
    exports2.public2aRoutes = (0, express_12.Router)();
    exports2.public2aRoutes.get("/venues/:slug", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await publicVenueService_1.publicVenueService.getPage(req.params.slug));
    }));
  }
});

