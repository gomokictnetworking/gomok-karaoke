var require_rateLimit = __commonJS({
  "../server/dist/middleware/rateLimit.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.searchLimiter = exports2.createRequestLimiter = exports2.loginLimiter = exports2.globalApiLimiter = void 0;
    var express_rate_limit_1 = __importDefault2(require_dist2());
    exports2.globalApiLimiter = (0, express_rate_limit_1.default)({
      windowMs: 60 * 1e3,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests. Please slow down and try again shortly." }
    });
    exports2.loginLimiter = (0, express_rate_limit_1.default)({
      windowMs: 15 * 60 * 1e3,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      // only failed attempts count against the limit
      message: { error: "Too many sign-in attempts. Please wait a few minutes and try again." }
    });
    exports2.createRequestLimiter = (0, express_rate_limit_1.default)({
      windowMs: 10 * 60 * 1e3,
      limit: 20,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many song requests from this device. Please wait a few minutes before requesting again." }
    });
    exports2.searchLimiter = (0, express_rate_limit_1.default)({
      windowMs: 60 * 1e3,
      limit: 90,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many searches. Please slow down." }
    });
  }
});

