var require_customerMiddleware = __commonJS({
  "../server/dist/auth/customerMiddleware.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.CUSTOMER_AUTH_COOKIE_NAME = void 0;
    exports2.requireCustomerAuth = requireCustomerAuth;
    exports2.optionalCustomerAuth = optionalCustomerAuth;
    var customerJwt_1 = require_customerJwt();
    var CUSTOMER_COOKIE_NAME = "gomok_customer_session";
    function requireCustomerAuth() {
      return (req, res, next) => {
        const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : void 0;
        const token = bearer ?? req.cookies?.[CUSTOMER_COOKIE_NAME];
        if (!token)
          return res.status(401).json({ error: "Not signed in" });
        try {
          req.customerAuth = (0, customerJwt_1.verifyCustomerAuthToken)(token);
          next();
        } catch {
          return res.status(401).json({ error: "Session expired or invalid" });
        }
      };
    }
    function optionalCustomerAuth() {
      return (req, _res, next) => {
        const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : void 0;
        const token = bearer ?? req.cookies?.[CUSTOMER_COOKIE_NAME];
        if (token) {
          try {
            req.customerAuth = (0, customerJwt_1.verifyCustomerAuthToken)(token);
          } catch {
          }
        }
        next();
      };
    }
    exports2.CUSTOMER_AUTH_COOKIE_NAME = CUSTOMER_COOKIE_NAME;
  }
});

