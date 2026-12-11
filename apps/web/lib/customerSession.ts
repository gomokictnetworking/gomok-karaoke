"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { CustomerDTO } from "@gomok/shared";
import { api, ApiError } from "./api";

/**
 * The signed-in customer (httpOnly session cookie set by the API), shared by
 * every customer page in the tab. "unknown" until the first /me check
 * finishes; "anonymous" when there is no valid session.
 */
type SessionState =
  | { status: "unknown"; customer: null }
  | { status: "anonymous"; customer: null }
  | { status: "signed-in"; customer: CustomerDTO }
  | { status: "error"; customer: null; error: string };

let state: SessionState = { status: "unknown", customer: null };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: SessionState) {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_STATE: SessionState = { status: "unknown", customer: null };

export function refreshCustomer(): Promise<void> {
  if (inflight) return inflight;
  inflight = api
    .get<CustomerDTO>("/api/customer/me")
    .then((customer) => setState({ status: "signed-in", customer }))
    .catch((err) => {
      if (err instanceof ApiError && err.status === 401) setState({ status: "anonymous", customer: null });
      else setState({ status: "error", customer: null, error: "Can't reach the karaoke system right now." });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function setSignedInCustomer(customer: CustomerDTO) {
  setState({ status: "signed-in", customer });
}

export async function signOutCustomer() {
  await api.post("/api/customer/auth/logout");
  setState({ status: "anonymous", customer: null });
}

export function useCustomer() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);

  useEffect(() => {
    if (state.status === "unknown") void refreshCustomer();
  }, []);

  const refresh = useCallback(() => refreshCustomer(), []);
  return { ...snapshot, refresh };
}
