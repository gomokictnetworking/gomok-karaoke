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
        <p className="text-white/70">Can&apos;t reach the karaoke system right now.</p>
        <p className="mt-1 text-xs text-white/40">Ask a staff member to check the venue PC.</p>
      </Centered>
    );
  }
  if (!venue) return <Centered>Loading…</Centered>;

  const here = `/request${tableCode ? `?table=${encodeURIComponent(tableCode)}` : ""}`;
  const accountHref = customer ? "/account" : `/account?next=${encodeURIComponent(here)}`;
  const visibleTracked = tracked.filter((t) => statuses[t.id] !== "gone");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col overflow-x-hidden px-4 pb-10 pt-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-white">{venue.name}</h1>
          <p className="text-xs text-white/40">{tableLabel ? tableLabel : tableCode ? `Table ${tableCode}` : "Karaoke requests"}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {publicQueue && (
            <div className="rounded-full bg-white/5 px-3 py-1 text-[11px] text-white/50">{publicQueue.pendingCount} in queue</div>
          )}
          <Link
            href={accountHref}
            className="max-w-28 truncate rounded-full border border-white/15 px-3 py-1 text-xs text-white/80 hover:border-(--color-gold-500)/50"
          >
            {session.status === "unknown" ? "Account" : customer ? customer.name?.split(" ")[0] || "My account" : "Sign in"}
          </Link>
        </div>
      </header>

      {publicQueue?.nowPlaying && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-(--color-gold-500)/30 bg-(--color-gold-500)/10 px-3 py-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-(--color-gold-500) live-pulse" />
          <p className="truncate text-xs text-(--color-gold-400)">
            Now singing: <span className="text-white">{publicQueue.nowPlaying.singerName}</span> - {publicQueue.nowPlaying.songTitle}
          </p>
        </div>
      )}

      {confirmation && (
        <div role="status" className="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4">
          <p className="font-medium text-emerald-300">Request sent! 🎤</p>
          <p className="mt-0.5 truncate text-sm text-white">{confirmation.song.title}</p>
          {confirmation.res.awaitingApproval || confirmation.res.position === null ? (
            <p className="mt-1 text-sm text-white/70">
              The host will review your request shortly - it&apos;ll join the queue once it&apos;s approved.
            </p>
          ) : (
            <p className="mt-1 text-sm text-white/70">
              You&apos;re number <span className="font-semibold text-white">{confirmation.res.position}</span> in the queue - roughly{" "}
              {formatWait(confirmation.res.estimatedWaitSeconds ?? 0)} until it&apos;s your turn.
            </p>
          )}
          <button onClick={() => setConfirmation(null)} className="mt-2 text-xs text-white/40 underline underline-offset-2">
            Request another song
          </button>
        </div>
      )}

      {visibleTracked.length > 0 && (
        <section aria-label="Your requests" className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-3">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/40">Your requests</h2>
          <ul className="space-y-2">
            {visibleTracked.map((t) => {
              const s = statuses[t.id];
              const status = s && s !== "gone" ? s : null;
              const finished = status && status.status !== "PENDING" && status.status !== "PLAYING";
              return (
                <li key={t.id} className="flex items-center gap-3 rounded-xl bg-black/20 px-3 py-2">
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
                      className="shrink-0 rounded-full border border-white/15 px-3 py-1 text-xs text-white/70 disabled:opacity-50"
                    >
                      {cancelling === t.id ? "Cancelling…" : "Cancel"}
                    </button>
                  )}
                  {(finished || t.kind === "approval") && (
                    <button onClick={() => dismissTracked(t.id)} aria-label={`Hide ${t.songTitle}`} className="shrink-0 px-1 text-white/30">
                      ✕
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {cancelError && <p className="mt-2 text-xs text-rose-400">{cancelError}</p>}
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
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm"
        >
          <span className="text-white/60">Sign in to save favorites, see your history and earn points.</span>
          <span className="shrink-0 text-(--color-gold-400)">Sign in →</span>
        </Link>
      )}

      <SongBrowser initialQuery={initialQuery} onPick={setSelectedSong} />

      <footer className="mt-8 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-white/30">
        <Link href={`/v/${venue.slug}`} className="underline underline-offset-2">
          About {venue.name}
        </Link>
        <Link href="/account/suggestions" className="underline underline-offset-2">
          Suggest a song
        </Link>
        <Link href="/account/feedback" className="underline underline-offset-2">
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
  return <div className="flex min-h-screen items-center justify-center px-6 text-center text-white/60">{children}</div>;
}
