import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors";
import { logger } from "../utils/logger";

/** Postgres error shape (node-postgres attaches `code` per the Postgres error-code table). */
interface PgError extends Error {
  code?: string;
  constraint?: string;
}

function isPgError(err: unknown): err is PgError {
  return err instanceof Error && typeof (err as PgError).code === "string";
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    if (err.status >= 500) logger.error(err.message, { code: err.code, path: req.path });
    return res.status(err.status).json({ error: err.message, code: err.code });
  }

  if (isPgError(err)) {
    if (err.code === "23505") {
      // unique_violation - e.g. duplicate table code, duplicate email
      return res.status(409).json({ error: "That value is already in use. Please choose another.", code: "UNIQUE_VIOLATION" });
    }
    if (err.code === "23503") {
      // foreign_key_violation - referencing something that doesn't exist
      return res.status(400).json({ error: "That references something that no longer exists.", code: "FOREIGN_KEY_VIOLATION" });
    }
    if (err.code === "23514") {
      // check_violation
      return res.status(400).json({ error: "That value isn't allowed.", code: "CHECK_VIOLATION" });
    }
  }

  logger.error("Unhandled error", { error: err instanceof Error ? err.stack : String(err), path: req.path });
  return res.status(500).json({ error: "Something went wrong on the server. Please try again." });
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ error: `No route: ${req.method} ${req.path}` });
}

/** Wrap an async route handler so thrown/rejected errors reach errorHandler instead of crashing the process. */
export function asyncRoute<T extends (req: Request, res: Response, next: NextFunction) => Promise<unknown>>(fn: T) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
