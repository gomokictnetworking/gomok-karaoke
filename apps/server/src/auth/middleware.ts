import { Request, Response, NextFunction } from "express";
import { verifyAuthToken, AuthTokenPayload } from "./jwt";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthTokenPayload;
    }
  }
}

const COOKIE_NAME = "gomok_session";

export function requireAuth(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const bearer = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7)
      : undefined;
    const token = bearer ?? req.cookies?.[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    try {
      const payload = verifyAuthToken(token);
      if (allowedRoles.length > 0 && !allowedRoles.includes(payload.roleKey)) {
        return res.status(403).json({ error: "Insufficient permissions" });
      }
      req.auth = payload;
      next();
    } catch {
      return res.status(401).json({ error: "Session expired or invalid" });
    }
  };
}

export const AUTH_COOKIE_NAME = COOKIE_NAME;
