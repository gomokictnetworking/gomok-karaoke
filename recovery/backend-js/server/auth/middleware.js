var require_middleware = __commonJS({
  "../server/dist/auth/middleware.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.AUTH_COOKIE_NAME = void 0;
    exports2.requireAuth = requireAuth;
    var jwt_1 = require_jwt();
    var COOKIE_NAME = "gomok_session";
    function requireAuth(...allowedRoles) {
      return (req, res, next) => {
        const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : void 0;
        const token = bearer ?? req.cookies?.[COOKIE_NAME];
        if (!token) {
          return res.status(401).json({ error: "Not authenticated" });
        }
        try {
          const payload = (0, jwt_1.verifyAuthToken)(token);
          if (allowedRoles.length > 0 && !allowedRoles.includes(payload.roleKey)) {
            return res.status(403).json({ error: "Insufficient permissions" });
          }
          if (req.venue && payload.roleKey !== "SUPER_ADMIN" && payload.venueId !== req.venue.id) {
            return res.status(403).json({ error: "Not authorized for this venue" });
          }
          req.auth = payload;
          next();
        } catch {
          return res.status(401).json({ error: "Session expired or invalid" });
        }
      };
    }
    exports2.AUTH_COOKIE_NAME = COOKIE_NAME;
  }
});

