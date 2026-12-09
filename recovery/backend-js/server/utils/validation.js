var require_validation2 = __commonJS({
  "../server/dist/utils/validation.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.isUuid = isUuid;
    exports2.requireUuidParams = requireUuidParams;
    exports2.resolveWithin = resolveWithin;
    var node_path_12 = __importDefault2(require("node:path"));
    var errors_1 = require_errors();
    var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    function isUuid(value) {
      return typeof value === "string" && UUID_RE.test(value);
    }
    function requireUuidParams(...paramNames) {
      return (req, res, next) => {
        for (const name of paramNames) {
          if (!isUuid(req.params[name])) {
            return res.status(400).json({ error: `Invalid ${name}` });
          }
        }
        next();
      };
    }
    function resolveWithin(root, ...segments) {
      const resolvedRoot = node_path_12.default.resolve(root);
      const resolved = node_path_12.default.resolve(resolvedRoot, ...segments);
      if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + node_path_12.default.sep)) {
        throw new errors_1.ValidationError("Resolved path escapes the allowed directory");
      }
      return resolved;
    }
  }
});

