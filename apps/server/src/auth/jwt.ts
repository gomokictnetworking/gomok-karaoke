import jwt from "jsonwebtoken";
import { env } from "../env";

export interface AuthTokenPayload {
  userId: string;
  tenantId: string | null;
  venueId: string | null;
  roleKey: string;
  email: string;
}

const EXPIRES_IN = "12h"; // a full shift

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: EXPIRES_IN });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  return jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
}
