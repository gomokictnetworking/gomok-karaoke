"use client";

import type {
  CustomerDTO,
  CustomerPerformanceStatsDTO,
  CustomerMembershipDTO,
  LoyaltySummaryDTO,
  ReferralActivityDTO,
  CustomerNotificationDTO,
  VenueEventDTO,
  NewSongDTO,
  SongSuggestionDTO,
  QueueEntryDTO,
  SongDTO,
  MenuCategoryDTO,
  MembershipTierDTO,
} from "@gomok/shared";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";

/**
 * Shapes the backend returns without a named DTO in @gomok/shared, composed
 * from the shared types so they stay in step with the server.
 * See apps/server/src/services/dashboardService.ts and publicVenueService.ts.
 */
export interface CustomerDashboardDTO {
  customer: CustomerDTO;
  currentRequests: QueueEntryDTO[];
  favoriteSongs: SongDTO[];
  performanceStats: CustomerPerformanceStatsDTO;
  membership: CustomerMembershipDTO | null;
  loyalty: LoyaltySummaryDTO;
  referrals: ReferralActivityDTO;
  unreadNotificationCount: number;
  recentNotifications: CustomerNotificationDTO[];
  upcomingEvents: VenueEventDTO[];
  newSongs: NewSongDTO[];
  mySuggestions: SongSuggestionDTO[];
}

export interface PublicVenuePageDTO {
  slug: string;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  contactPhone: string | null;
  contactEmail: string | null;
  address: string | null;
  seoDescription: string | null;
  upcomingEvents: VenueEventDTO[];
  menu: MenuCategoryDTO[];
  membershipTiers: MembershipTierDTO[];
  newSongs: NewSongDTO[];
}

export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return "Can't reach the karaoke system right now.";
  return fallback;
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, opts);
}

export function formatDateTime(iso: string): string {
  return formatDate(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function formatMoney(amount: number | null, currency: string): string {
  if (amount === null) return "";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function formatWait(seconds: number): string {
  if (seconds < 60) return "under a minute";
  const mins = Math.round(seconds / 60);
  return `about ${mins} minute${mins === 1 ? "" : "s"}`;
}

export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Venue tier benefits are free-form JSON set by the venue admin; render the readable ones. */
export function describeBenefits(benefits: Record<string, unknown>): string[] {
  return Object.entries(benefits)
    .filter(([, v]) => v !== false && v !== null && v !== undefined && v !== "")
    .map(([k, v]) => {
      const label = k
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase());
      if (v === true) return label;
      if (typeof v === "string" || typeof v === "number") return `${label}: ${v}`;
      if (Array.isArray(v)) return `${label}: ${v.join(", ")}`;
      return label;
    });
}

export const MILESTONE_LABELS: Record<string, string> = {
  FIRST_PERFORMANCE: "First performance",
  TEN_SONGS: "10 songs sung",
  FIFTY_SONGS: "50 songs sung",
  REGULAR_SINGER: "Regular singer",
};

export const SUGGESTION_STATUS_LABELS: Record<string, string> = {
  SUGGESTED: "Suggested",
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  ADDED: "Added to the library",
  UNAVAILABLE: "Unavailable",
  REJECTED: "Not added",
};

export const QUEUE_STATUS_LABELS: Record<string, string> = {
  PENDING: "In the queue",
  PLAYING: "On stage now",
  COMPLETED: "Sung",
  SKIPPED: "Skipped",
  NO_SHOW: "Missed",
  REMOVED: "Removed",
};

/** GET `path` once (and on reload()); `null` path waits. Keeps the last good data while reloading. */
export function useApiData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<T>(path)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload, setData };
}
