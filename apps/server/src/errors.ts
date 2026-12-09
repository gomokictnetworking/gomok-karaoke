/**
 * Typed application errors. Services throw these; the central error handler
 * (middleware/errorHandler.ts) maps them to HTTP status codes and a stable
 * machine-readable `code` the frontend can branch on.
 */
export class AppError extends Error {
  constructor(message: string, public status: number, public code: string) {
    super(message);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(what: string) {
    super(`${what} not found`, 404, "NOT_FOUND");
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, "VALIDATION_ERROR");
  }
}

export class DuplicateRequestError extends AppError {
  constructor(message = "This song was already requested for this singer/table a moment ago.") {
    super(message, 409, "DUPLICATE_REQUEST");
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, "CONFLICT");
  }
}

export class AuthError extends AppError {
  constructor(message = "Invalid credentials") {
    super(message, 401, "AUTH_ERROR");
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Not authorized") {
    super(message, 403, "FORBIDDEN");
  }
}
