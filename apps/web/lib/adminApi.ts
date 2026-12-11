"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { getApiBase } from "./apiBase";

/** Roles that can write anything under /api/admin (requireAuth(...ADMIN_ROLES) on the server). */
export const ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"] as const;
/** Roles that can read most of /api/admin (requireAuth(...ADMIN_OR_OPERATOR)). */
export const ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"] as const;

export function isAdminRole(role: string): boolean {
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

/**
 * lib/api.ts has no PUT helper (only the lyrics endpoint needs one), so this
 * mirrors its error handling for that single verb.
 */
export async function apiPut<T>(path: string, data: unknown): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const b = body as { error?: unknown; code?: unknown } | null;
    throw new ApiError(b && typeof b === "object" && b.error ? String(b.error) : `Request failed (${res.status})`, res.status, b?.code ? String(b.code) : undefined);
  }
  return body as T;
}

/** Absolute URL for something the API server serves directly (e.g. /media/promotions/...). */
export function apiAssetUrl(path: string): string {
  return `${getApiBase()}${path}`;
}

export { api, ApiError };

/**
 * Small load-state hook for admin screens: runs `loader` on mount and when
 * `deps` change, exposes loading/error and a reload. Stale responses from an
 * earlier run are dropped.
 */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const runId = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(async () => {
    const id = ++runId.current;
    setLoading(true);
    try {
      const result = await loaderRef.current();
      if (id === runId.current) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (id === runId.current) setError(errorMessage(err, "Failed to load"));
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, setData, error, loading, reload };
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString();
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString();
}

/** ISO string -> value for <input type="datetime-local"> in the browser's local time. */
export function toLocalInput(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function humanize(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}
