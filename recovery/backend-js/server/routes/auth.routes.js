var require_auth_routes = __commonJS({
  "../server/dist/routes/auth.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.authRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var authService_1 = require_authService();
    var errorHandler_12 = require_errorHandler();
    var middleware_1 = require_middleware();
    var errors_1 = require_errors();
    var rateLimit_12 = require_rateLimit();
    exports2.authRoutes = (0, express_12.Router)();
    var loginSchema = zod_1.z.object({ email: zod_1.z.string().email(), password: zod_1.z.string().min(1) });
    exports2.authRoutes.post("/login", rateLimit_12.loginLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError("Email and password are required");
      const { token, user } = await authService_1.authService.login(parsed.data.email, parsed.data.password);
      res.cookie(middleware_1.AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.secure,
        maxAge: 12 * 60 * 60 * 1e3
      });
      res.json({ token, user });
    }));
    exports2.authRoutes.post("/logout", (_req, res) => {
      res.clearCookie(middleware_1.AUTH_COOKIE_NAME);
      res.status(204).end();
    });
    exports2.authRoutes.get("/me", (0, middleware_1.requireAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ auth: req.auth });
    }));
  }
});

