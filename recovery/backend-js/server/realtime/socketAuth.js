var require_socketAuth = __commonJS({
  "../server/dist/realtime/socketAuth.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.getStaffAuthFromSocket = getStaffAuthFromSocket;
    var cookie_1 = __importDefault2(require_cookie());
    var jwt_1 = require_jwt();
    var COOKIE_NAME = "gomok_session";
    function getStaffAuthFromSocket(socket) {
      const raw = socket.handshake.headers.cookie;
      if (!raw)
        return null;
      try {
        const parsed = cookie_1.default.parse(raw);
        const token = parsed[COOKIE_NAME];
        if (!token)
          return null;
        return (0, jwt_1.verifyAuthToken)(token);
      } catch {
        return null;
      }
    }
  }
});

