/**
 * Typed application errors. Routes catch these (via the errorHandler
 * middleware) and turn them into the right HTTP status + a message that's
 * safe to show a customer or operator - never a raw stack trace.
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
