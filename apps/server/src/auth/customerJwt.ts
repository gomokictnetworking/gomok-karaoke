import jwt from "jsonwebtoken";
import { env } from "../env";

/** Customer (guest loyalty account) session - separate from staff sessions. */
export interface CustomerAuthTokenPayload {
  customerId: string;
  tenantId: string;
}

// Customers stay signed in on their own phone across visits.
const EXPIRES_IN = "30d";

export function signCustomerAuthToken(payload: CustomerAuthTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: EXPIRES_IN });
}

export function verifyCustomerAuthToken(token: string): CustomerAuthTokenPayload {
  return jwt.verify(token, env.jwtSecret) as CustomerAuthTokenPayload;
}
