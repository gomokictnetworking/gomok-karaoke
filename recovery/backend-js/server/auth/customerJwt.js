var require_customerJwt = __commonJS({
  "../server/dist/auth/customerJwt.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.signCustomerAuthToken = signCustomerAuthToken;
    exports2.verifyCustomerAuthToken = verifyCustomerAuthToken;
    var jsonwebtoken_1 = __importDefault2(require_jsonwebtoken());
    var env_12 = require_env();
    var EXPIRES_IN = "30d";
    function signCustomerAuthToken(payload) {
      return jsonwebtoken_1.default.sign(payload, env_12.env.jwtSecret, { expiresIn: EXPIRES_IN });
    }
    function verifyCustomerAuthToken(token) {
      return jsonwebtoken_1.default.verify(token, env_12.env.jwtSecret);
    }
  }
});

