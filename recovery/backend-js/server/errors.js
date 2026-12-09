var require_errors = __commonJS({
  "../server/dist/errors.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.ForbiddenError = exports2.AuthError = exports2.ConflictError = exports2.DuplicateRequestError = exports2.ValidationError = exports2.NotFoundError = exports2.AppError = void 0;
    var AppError = class extends Error {
      constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = "AppError";
      }
    };
    exports2.AppError = AppError;
    var NotFoundError = class extends AppError {
      constructor(what) {
        super(`${what} not found`, 404, "NOT_FOUND");
      }
    };
    exports2.NotFoundError = NotFoundError;
    var ValidationError = class extends AppError {
      constructor(message) {
        super(message, 400, "VALIDATION_ERROR");
      }
    };
    exports2.ValidationError = ValidationError;
    var DuplicateRequestError = class extends AppError {
      constructor(message = "This song was already requested for this singer/table a moment ago.") {
        super(message, 409, "DUPLICATE_REQUEST");
      }
    };
    exports2.DuplicateRequestError = DuplicateRequestError;
    var ConflictError = class extends AppError {
      constructor(message) {
        super(message, 409, "CONFLICT");
      }
    };
    exports2.ConflictError = ConflictError;
    var AuthError = class extends AppError {
      constructor(message = "Invalid credentials") {
        super(message, 401, "AUTH_ERROR");
      }
    };
    exports2.AuthError = AuthError;
    var ForbiddenError = class extends AppError {
      constructor(message = "Not authorized") {
        super(message, 403, "FORBIDDEN");
      }
    };
    exports2.ForbiddenError = ForbiddenError;
  }
});

