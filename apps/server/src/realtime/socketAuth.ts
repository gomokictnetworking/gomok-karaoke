import type { Socket } from "socket.io";
import cookie from "cookie";
import { verifyAuthToken, AuthTokenPayload } from "../auth/jwt";

const COOKIE_NAME = "gomok_session";

/** Staff session from the socket handshake's cookie, or null if absent/invalid. */
export function getStaffAuthFromSocket(socket: Socket): AuthTokenPayload | null {
  const raw = socket.handshake.headers.cookie;
  if (!raw) return null;
  try {
    const parsed = cookie.parse(raw);
    const token = parsed[COOKIE_NAME];
    if (!token) return null;
    return verifyAuthToken(token);
  } catch {
    return null;
  }
}
