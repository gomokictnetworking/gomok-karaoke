var require_display_routes = __commonJS({
  "../server/dist/routes/display.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.displayRoutes = void 0;
    var express_12 = require_express2();
    var queueService_1 = require_queueService();
    var errorHandler_12 = require_errorHandler();
    exports2.displayRoutes = (0, express_12.Router)();
    exports2.displayRoutes.get("/", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await queueService_1.queueService.getDisplaySnapshot(req.venue.id));
    }));
  }
});

