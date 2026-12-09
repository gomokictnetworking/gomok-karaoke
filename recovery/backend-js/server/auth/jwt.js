var require_jwt = __commonJS({
  "../server/dist/auth/jwt.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.signAuthToken = signAuthToken;
    exports2.verifyAuthToken = verifyAuthToken;
    var jsonwebtoken_1 = __importDefault2(require_jsonwebtoken());
    var env_12 = require_env();
    var EXPIRES_IN = "12h";
    function signAuthToken(payload) {
      return jsonwebtoken_1.default.sign(payload, env_12.env.jwtSecret, { expiresIn: EXPIRES_IN });
    }
    function verifyAuthToken(token) {
      return jsonwebtoken_1.default.verify(token, env_12.env.jwtSecret);
    }
  }
});

