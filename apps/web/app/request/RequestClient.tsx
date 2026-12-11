"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { SongDTO, CreateRequestResponse, PublicQueueSnapshotDTO, PublicRequestStatusDTO } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { api } from "@/lib/api";
import { useVenue } from "@/lib/useVenue";
import { getSocket } from "@/lib/socket";
import { useCustomer } from "@/lib/customerSession";
import { QUEUE_STATUS_LABELS, errorMessage, formatWait } from "@/lib/customerApi";
import SongBrowser from "@/components/customer/SongBrowser";
import RequestSheet from "@/components/customer/RequestSheet";
import { Skeleton, cardClass, focusRing } from "@/components/customer/ui";
import { IconCheck, IconChevronRight, IconClose, IconMic, IconQueue, IconStar, IconUser } from "@/components/customer/icons";

const SINGER_NAME_KEY = "gomok:singerName";
const MY_REQUESTS_KEY = "gomok:myRequests";
const TRACK_FOR_MS = 6 * 60 * 60 * 1000;
const STATUS_POLL_MS = 15_000;

/** Requests made from this device, remembered so the customer can follow (and cancel) them. */
interface TrackedRequest {
  kind: "queue" | "approval";
  id: string;
  songTitle: string;
  artist: string;
  singerName: string;
  at: number;
}

function loadTracked(): TrackedRequest[] {
  try {
    const raw = localStorage.getItem(MY_REQUESTS_KEY);
    const list = raw ? (JSON.parse(raw) as TrackedRequest[]) : [];
    return list.filter((r) => Date.now() - r.at < TRACK_FOR_MS);
  } catch {
    return [];
  }
}

function saveTracked(list: TrackedRequest[]) {
  try {
    localStorage.setItem(MY_REQUESTS_KEY, JSON.stringify(list));
  } catch {
    // storage full or disabled: tracking is a convenience only
  }
}

export default function RequestClient() {
  const searchParams = useSearchParams();
  const tableCode = searchParams.get("table");
  const initialQuery = searchParams.get("q") ?? "";
  const { venue, error: venueError } = useVenue();
  const session = useCustomer();
  const customer = session.status === "signed-in" ? session.customer : null;

  const [tableLabel, setTableLabel] = useState<string | null>(null);
  const [selectedSong, setSelectedSong] = useState<SongDTO | null>(null);
  const [savedName, setSavedName] = useState("");
  const [confirmation, setConfirmation] = useState<{ res: CreateRequestResponse; song: SongDTO } | null>(null);
  const [publicQueue, setPublicQueue] = useState<PublicQueueSnapshotDTO | null>(null);
  const [tracked, setTracked] = useState<TrackedRequest[]>([]);
  const [statuses, setStatuses] = useState<Record<string, PublicRequestStatusDTO | "gone">>({});
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSavedName(sessionStorage.getItem(SINGER_NAME_KEY) ?? "");
    setTracked(loadTracked());
  }, []);

  useEffect(() => {
    if (!tableCode || !venue) return;
    api
      .get<{ table: { label: string; code: string } | null }>(`/api/public/table?code=${encodeURIComponent(tableCode)}`)
      .then((r) => setTableLabel(r.table?.label ?? null))
      .catch(() => setTableLabel(null));
  }, [tableCode, venue]);

  // Realtime "now playing" ribbon + live pending count, privacy-limited (no other singer's name/table shown).
  useEffect(() => {
    if (!venue) return;
    api
      .get<PublicQueueSnapshotDTO>("/api/requests/public-queue")
      .then(setPublicQueue)
      .catch(() => undefined);
    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId: venue.id, role: "customer", tableCode });
    const onSnapshot = (snap: PublicQueueSnapshotDTO) => setPublicQueue(snap);
    socket.on("connect", join);
    socket.on(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, onSnapshot);
    if (socket.connected) join();
    return () => {
      socket.off("connect", join);
      socket.off(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, onSnapshot);
    };
  }, [venue, tableCode]);

  useEffect(() => {
    if (!customer) {
      setFavoriteIds(new Set());
      return;
    }
    api
      .get<{ songs: SongDTO[] }>("/api/customer/favorites")
      .then((r) => setFavoriteIds(new Set(r.songs.map((s) => s.id))))
      .catch(() => undefined);
  }, [customer]);

  // Follow this device's queued requests: refresh on every public snapshot
  // (something in the queue changed) and on a slow timer as a fallback.
  const queueIds = tracked.filter((t) => t.kind === "queue").map((t) => t.id).join(",");
  const refreshStatuses = useCallback(async () => {
    const ids = queueIds ? queueIds.split(",") : [];
    if (ids.length === 0) return;
    const entries = await Promise.all(
      ids.map((id) =>
        api
          .get<PublicRequestStatusDTO>(`/api/requests/${id}/status`)
          .then((s) => [id, s] as const)
          .catch((err) => [id, err?.status === 404 ? ("gone" as const) : null] as const)
      )
    );
    setStatuses((prev) => {
      const next = { ...prev };
      for (const [id, s] of entries) if (s) next[id] = s;
      return next;
    });
  }, [queueIds]);

  useEffect(() => {
    if (!venue || !queueIds) return;
    void refreshStatuses();
    const t = setInterval(refreshStatuses, STATUS_POLL_MS);
    return () => clearInterval(t);
  }, [venue, queueIds, refreshStatuses, publicQueue?.serverTime]);

  const onSubmitted = useCallback(
    (res: CreateRequestResponse, singerName: string) => {
      if (!selectedSong) return;
      sessionStorage.setItem(SINGER_NAME_KEY, singerName);
      setSavedName(singerName);
      const id = res.queueEntry?.id ?? res.pendingApprovalId;
      if (id) {
        const entry: TrackedRequest = {
          kind: res.queueEntry ? "queue" : "approval",
          id,
          songTitle: selectedSong.title,
          artist: selectedSong.artist,
          singerName,
          at: Date.now(),
        };
        setTracked((prev) => {
          const next = [entry, ...prev.filter((p) => p.id !== id)];
          saveTracked(next);
          return next;
        });
      }
      setConfirmation({ res, song: selectedSong });
      setSelectedSong(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [selectedSong]
  );

  const dismissTracked = (id: string) =>
    setTracked((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveTracked(next);
      return next;
    });

  async function cancel(id: string) {
    setCancelling(id);
    setCancelError(null);
    try {
      await api.delete(`/api/requests/${id}`);
      dismissTracked(id);
    } catch (err) {
      setCancelError(errorMessage(err));
      void refreshStatuses();
    } finally {
      setCancelling(null);
    }
  }

  async function toggleFavorite(songId: string) {
    const isFav = favoriteIds.has(songId);
    if (isFav) await api.delete(`/api/customer/favorites/${songId}`);
    else await api.post("/api/customer/favorites", { songId });
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(songId);
      else next.add(songId);
      return next;
    });
  }

  if (venueError) {
    return (
      <Centered>
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 text-white/40">
          <IconMic className="h-5 w-5" />
        </span>
        <p className="font-medium text-white/85">Can&apos;t reach the karaoke system right now.</p>
        <p className="mt-1 text-sm text-white/40">Ask a staff member to check the venue PC.</p>
      </Centered>
    );
  }
  if (!venue)
    return (
      <main role="status" aria-label="Loading" className="mx-auto max-w-md space-y-4 px-4 pt-6">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-7 w-3/5" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-[60px] rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </main>
    );

  const here = `/request${tableCode ? `?table=${encodeURIComponent(tableCode)}` : ""}`;
  const accountHref = customer ? "/account" : `/account?next=${encodeURIComponent(here)}`;
  const visibleTracked = tracked.filter((t) => statuses[t.id] !== "gone");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col overflow-x-hidden px-4 pb-10 pt-6">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-(--color-gold-400)">
            {tableLabel ? tableLabel : tableCode ? `Table ${tableCode}` : "Karaoke requests"}
          </p>
          <h1 className="mt-1 line-clamp-2 text-[22px] font-semibold leading-tight tracking-tight text-white">{venue.name}</h1>
        </div>
        <Link
          href={accountHref}
          aria-label={customer ? "My account" : "Sign in"}
          className={`flex h-11 shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] pl-1.5 pr-4 text-sm text-white/80 transition duration-150 hover:border-white/20 hover:text-white active:scale-95 ${focusRing}`}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08]">
            <IconUser className="h-4 w-4" />
          </span>
          <span className="max-w-20 truncate">
            {session.status === "unknown" ? "Account" : customer ? customer.name?.split(" ")[0] || "Account" : "Sign in"}
          </span>
        </Link>
      </header>

      <div className={`${cardClass} mb-4 flex items-center gap-3 px-4 py-3`}>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            publicQueue?.nowPlaying ? "live-pulse bg-(--color-gold-500) text-black" : "border border-white/10 text-white/40"
          }`}
        >
          <IconMic className="h-3.5 w-3.5" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm">
          {publicQueue?.nowPlaying ? (
            <>
              <span className="text-white/45">Now singing </span>
              <span className="text-white">{publicQueue.nowPlaying.singerName}</span>
              <span className="text-white/45"> · {publicQueue.nowPlaying.songTitle}</span>
            </>
          ) : (
            <span className="text-white/45">{publicQueue ? "The stage is open" : "Connecting…"}</span>
          )}
        </p>
        {publicQueue && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-white/50">
            <IconQueue className="h-4 w-4" /> {publicQueue.pendingCount}
            <span className="sr-only"> in queue</span>
          </span>
        )}
      </div>

      {confirmation && (
        <div role="status" className={`${cardClass} relative mb-4 overflow-hidden !border-(--color-gold-500)/30 p-5`}>
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-36 w-36 rounded-full bg-(--color-gold-500)/15 blur-2xl" />
          <div className="relative flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--color-gold-500) text-black">
              <IconCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold tracking-tight text-white">Request sent</p>
              <p className="truncate text-sm text-white/55">{confirmation.song.title}</p>
            </div>
          </div>
          {confirmation.res.awaitingApproval || confirmation.res.position === null ? (
            <p className="relative mt-3 text-sm text-white/60">
              The host will review your request shortly - it&apos;ll join the queue once it&apos;s approved.
            </p>
          ) : (
            <p className="relative mt-3 text-sm text-white/60">
              You&apos;re number <span className="font-semibold text-white">{confirmation.res.position}</span> in the queue - roughly{" "}
              {formatWait(confirmation.res.estimatedWaitSeconds ?? 0)} until it&apos;s your turn.
            </p>
          )}
          <button
            onClick={() => setConfirmation(null)}
            className={`relative mt-3 rounded-lg text-xs text-white/40 underline underline-offset-4 transition-colors duration-150 hover:text-white ${focusRing}`}
          >
            Dismiss
          </button>
        </div>
      )}

      {visibleTracked.length > 0 && (
        <section aria-label="Your requests" className={`${cardClass} mb-4 p-4`}>
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Your requests</h2>
          <ul className="space-y-2">
            {visibleTracked.map((t) => {
              const s = statuses[t.id];
              const status = s && s !== "gone" ? s : null;
              const finished = status && status.status !== "PENDING" && status.status !== "PLAYING";
              return (
                <li key={t.id} className="flex min-h-14 items-center gap-3 rounded-xl border border-white/[0.06] bg-black/25 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">{t.songTitle}</div>
                    <div className="truncate text-xs text-white/40">
                      {t.singerName} ·{" "}
                      {t.kind === "approval"
                        ? "Waiting for host approval"
                        : !status
                          ? "Checking…"
                          : status.status === "PENDING" && status.position
                            ? `#${status.position} · ${formatWait(status.estimatedWaitSeconds ?? 0)}`
                            : QUEUE_STATUS_LABELS[status.status] ?? status.status}
                    </div>
                  </div>
                  {status?.status === "PLAYING" && <span className="h-2 w-2 shrink-0 rounded-full bg-(--color-gold-500) live-pulse" />}
                  {status?.canCancel && (
                    <button
                      onClick={() => cancel(t.id)}
                      disabled={cancelling === t.id}
                      className={`shrink-0 rounded-full border border-white/10 px-3.5 py-2 text-xs text-white/70 transition duration-150 hover:border-rose-300/40 hover:text-rose-200 active:scale-95 disabled:opacity-50 ${focusRing}`}
                    >
                      {cancelling === t.id ? "Cancelling…" : "Cancel"}
                    </button>
                  )}
                  {(finished || t.kind === "approval") && (
                    <button
                      onClick={() => dismissTracked(t.id)}
                      aria-label={`Hide ${t.songTitle}`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/30 transition-colors duration-150 hover:text-white ${focusRing}`}
                    >
                      <IconClose className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {cancelError && <p role="alert" className="mt-2 text-xs text-rose-300">{cancelError}</p>}
          {visibleTracked.some((t) => t.kind === "approval") && (
            <p className="mt-2 text-[11px] text-white/30">
              {customer ? (
                <>
                  Approved requests show up in <Link href="/account" className="underline">your account</Link>.
                </>
              ) : (
                "Approved requests appear on the TV queue."
              )}
            </p>
          )}
        </section>
      )}

      {session.status === "anonymous" && (
        <Link
          href={accountHref}
          className={`group mb-5 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3.5 text-sm transition-colors duration-150 hover:border-(--color-gold-500)/30 ${focusRing}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400)">
            <IconStar className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 text-white/55">Sign in to save favorites, track your history and earn points.</span>
          <IconChevronRight className="h-4 w-4 shrink-0 text-white/30 transition-transform duration-150 group-hover:translate-x-0.5" />
        </Link>
      )}

      <SongBrowser initialQuery={initialQuery} onPick={setSelectedSong} />

      <footer className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-white/35 [&_a]:rounded [&_a]:transition-colors [&_a]:duration-150 hover:[&_a]:text-white/70">
        <Link href={`/v/${venue.slug}`} className={focusRing}>
          About {venue.name}
        </Link>
        <Link href="/account/suggestions" className={focusRing}>
          Suggest a song
        </Link>
        <Link href="/account/feedback" className={focusRing}>
          Feedback
        </Link>
      </footer>

      {selectedSong && (
        <RequestSheet
          key={selectedSong.id}
          song={selectedSong}
          tableCode={tableCode}
          initialSingerName={savedName || customer?.name || ""}
          favorite={customer ? { isFavorite: favoriteIds.has(selectedSong.id), toggle: () => toggleFavorite(selectedSong.id) } : undefined}
          onClose={() => setSelectedSong(null)}
          onSubmitted={onSubmitted}
        />
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center text-white/60">{children}</div>;
}
