var require_errorHandler = __commonJS({
  "../server/dist/middleware/errorHandler.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.errorHandler = errorHandler;
    exports2.notFoundHandler = notFoundHandler;
    exports2.asyncRoute = asyncRoute;
    var errors_1 = require_errors();
    var logger_12 = require_logger();
    function isPgError(err) {
      return err instanceof Error && typeof err.code === "string";
    }
    function errorHandler(err, req, res, _next) {
      if (err instanceof errors_1.AppError) {
        if (err.status >= 500)
          logger_12.logger.error(err.message, { code: err.code, path: req.path });
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      if (isPgError(err)) {
        if (err.code === "23505") {
          return res.status(409).json({ error: "That value is already in use. Please choose another.", code: "UNIQUE_VIOLATION" });
        }
        if (err.code === "23503") {
          return res.status(400).json({ error: "That references something that no longer exists.", code: "FOREIGN_KEY_VIOLATION" });
        }
        if (err.code === "23514") {
          return res.status(400).json({ error: "That value isn't allowed.", code: "CHECK_VIOLATION" });
        }
      }
      logger_12.logger.error("Unhandled error", { error: err instanceof Error ? err.stack : String(err), path: req.path });
      return res.status(500).json({ error: "Something went wrong on the server. Please try again." });
    }
    function notFoundHandler(req, res) {
      res.status(404).json({ error: `No route: ${req.method} ${req.path}` });
    }
    function asyncRoute(fn) {
      return (req, res, next) => {
        fn(req, res, next).catch(next);
      };
    }
  }
});

