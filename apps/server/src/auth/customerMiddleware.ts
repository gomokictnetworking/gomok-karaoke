import { Request, Response, NextFunction } from "express";
import { verifyCustomerAuthToken, CustomerAuthTokenPayload } from "./customerJwt";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      customerAuth?: CustomerAuthTokenPayload;
    }
  }
}

const CUSTOMER_COOKIE_NAME = "gomok_customer_session";

function readToken(req: Request): string | undefined {
  const bearer = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.slice(7)
    : undefined;
  return bearer ?? req.cookies?.[CUSTOMER_COOKIE_NAME];
}

export function requireCustomerAuth() {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = readToken(req);
    if (!token) return res.status(401).json({ error: "Not signed in" });
    try {
      req.customerAuth = verifyCustomerAuthToken(token);
      next();
    } catch {
      return res.status(401).json({ error: "Session expired or invalid" });
    }
  };
}

/** Attaches req.customerAuth when a valid session is present; never rejects. */
export function optionalCustomerAuth() {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = readToken(req);
    if (token) {
      try {
        req.customerAuth = verifyCustomerAuthToken(token);
      } catch {
        // stale/invalid cookie: treat as anonymous
      }
    }
    next();
  };
}

export const CUSTOMER_AUTH_COOKIE_NAME = CUSTOMER_COOKIE_NAME;
