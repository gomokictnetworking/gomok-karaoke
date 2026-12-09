import path from "node:path";
import { Request, Response, NextFunction } from "express";
import { ValidationError } from "../errors";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/**
 * Route guard: 400 instead of a Postgres "invalid input syntax for type uuid"
 * 500 when a path param isn't a UUID.
 */
export function requireUuidParams(...paramNames: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    for (const name of paramNames) {
      if (!isUuid(req.params[name])) {
        return res.status(400).json({ error: `Invalid ${name}` });
      }
    }
    next();
  };
}

/** path.resolve, but refuses any result outside `root` (path traversal guard). */
export function resolveWithin(root: string, ...segments: string[]): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, ...segments);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) {
    throw new ValidationError("Resolved path escapes the allowed directory");
  }
  return resolved;
}
