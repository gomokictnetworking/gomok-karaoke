"use client";

/**
 * Resolves the local API server's base URL.
 *
 * The customer's phone, the operator PC, and the TV browser are three
 * different devices on the same venue LAN, each opening this same Next.js
 * app from a different URL (a table's QR code, the operator's desktop
 * shortcut, the TV's browser). Hard-coding an API URL at build time would
 * mean rebuilding the app (or hand-editing env vars) every time the venue's
 * network changes. Instead we default to "whatever hostname you're
 * currently browsing from, on the API's port" - so the same build works
 * from localhost, a LAN IP, or a LAN hostname without any configuration.
 */
export function getApiBase(): string {
  const explicit = process.env.NEXT_PUBLIC_API_URL;
  if (explicit) return explicit.replace(/\/$/, "");

  if (typeof window === "undefined") return "http://localhost:4000";

  const port = process.env.NEXT_PUBLIC_API_PORT || "4000";
  return `${window.location.protocol}//${window.location.hostname}:${port}`;
}
