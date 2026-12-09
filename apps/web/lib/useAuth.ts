"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "./api";

export interface AuthUser {
  userId: string;
  email: string;
  roleKey: string;
  venueId: string | null;
  tenantId: string | null;
}

type AuthState = { status: "loading" } | { status: "authenticated"; user: AuthUser } | { status: "unauthenticated" };

/** Checks the httpOnly session cookie set by /api/auth/login. Redirect-on-401 is left to the caller so pages can choose where to send people. */
export function useAuth() {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ auth: AuthUser }>("/api/auth/me")
      .then((r) => !cancelled && setState({ status: "authenticated", user: r.auth }))
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) setState({ status: "unauthenticated" });
        else setState({ status: "unauthenticated" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

export async function logout() {
  await api.post("/api/auth/logout").catch(() => undefined);
}
