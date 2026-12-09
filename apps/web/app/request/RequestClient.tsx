"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { SongDTO, CreateRequestResponse, PublicQueueSnapshotDTO } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { api, ApiError } from "@/lib/api";
import { useVenue } from "@/lib/useVenue";
import { getSocket } from "@/lib/socket";

const SINGER_NAME_KEY = "gomok:singerName";
const RECENT_REQUEST_WINDOW_MS = 2 * 60 * 1000;

function formatWait(seconds: number): string {
  if (seconds < 60) return "under a minute";
  const mins = Math.round(seconds / 60);
  return `about ${mins} minute${mins === 1 ? "" : "s"}`;
}

export default function RequestClient() {
  const searchParams = useSearchParams();
  const tableCode = searchParams.get("table");
  const { venue, error: venueError } = useVenue();

  const [tableLabel, setTableLabel] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedSong, setSelectedSong] = useState<SongDTO | null>(null);
  const [singerName, setSingerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<CreateRequestResponse | null>(null);
  const [publicQueue, setPublicQueue] = useState<PublicQueueSnapshotDTO | null>(null);
  const recentlyRequested = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const saved = typeof window !== "undefined" ? sessionStorage.getItem(SINGER_NAME_KEY) : null;
    if (saved) setSingerName(saved);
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
    const socket = getSocket();
    socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId: venue.id, role: "customer", tableCode });
    const onSnapshot = (snap: PublicQueueSnapshotDTO) => setPublicQueue(snap);
    socket.on(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, onSnapshot);
    return () => {
      socket.off(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, onSnapshot);
    };
  }, [venue, tableCode]);

  // Debounced search.
  useEffect(() => {
    if (!venue) return;
    const handle = setTimeout(() => {
      setSearching(true);
      api
        .get<{ songs: SongDTO[] }>(`/api/songs?q=${encodeURIComponent(query)}`)
        .then((r) => setResults(r.songs))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(handle);
  }, [query, venue]);

  const openSong = useCallback((song: SongDTO) => {
    setSubmitError(null);
    setSelectedSong(song);
  }, []);

  const submit = useCallback(async () => {
    if (!selectedSong || !venue) return;
    const trimmedName = singerName.trim();
    if (!trimmedName) {
      setSubmitError("Please enter the singer's name.");
      return;
    }

    const lastRequestedAt = recentlyRequested.current.get(selectedSong.id);
    if (lastRequestedAt && Date.now() - lastRequestedAt < RECENT_REQUEST_WINDOW_MS) {
      setSubmitError("This song was just requested from this device. Give it a moment before requesting it again.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      sessionStorage.setItem(SINGER_NAME_KEY, trimmedName);
      const clientRequestId = crypto.randomUUID();
      const res = await api.post<CreateRequestResponse>("/api/requests", {
        songId: selectedSong.id,
        singerName: trimmedName,
        tableCode: tableCode ?? undefined,
        clientRequestId,
      });
      recentlyRequested.current.set(selectedSong.id, Date.now());
      setConfirmation(res);
      setSelectedSong(null);
      setQuery("");
      setResults([]);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }, [selectedSong, singerName, tableCode, venue]);

  if (venueError) {
    return (
      <Centered>
        <p className="text-white/70">Can&apos;t reach the karaoke system right now.</p>
        <p className="mt-1 text-xs text-white/40">Ask a staff member to check the venue PC.</p>
      </Centered>
    );
  }
  if (!venue) return <Centered>Loading…</Centered>;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col px-4 pb-10 pt-6">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">{venue.name}</h1>
          <p className="text-xs text-white/40">{tableLabel ? tableLabel : tableCode ? `Table ${tableCode}` : "Karaoke requests"}</p>
        </div>
        {publicQueue && (
          <div className="rounded-full bg-white/5 px-3 py-1 text-right text-[11px] text-white/50">
            {publicQueue.pendingCount} in queue
          </div>
        )}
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
        <div className="mb-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4">
          <p className="font-medium text-emerald-300">Request sent! 🎤</p>
          {confirmation.awaitingApproval || confirmation.position === null ? (
            <p className="mt-1 text-sm text-white/70">
              The host will review your request shortly - you&apos;ll see it in the queue once it&apos;s approved.
            </p>
          ) : (
            <p className="mt-1 text-sm text-white/70">
              You&apos;re number <span className="font-semibold text-white">{confirmation.position}</span> in the queue - roughly{" "}
              {formatWait(confirmation.estimatedWaitSeconds ?? 0)} until it&apos;s your turn.
            </p>
          )}
          <button onClick={() => setConfirmation(null)} className="mt-2 text-xs text-white/40 underline underline-offset-2">
            Request another song
          </button>
        </div>
      )}

      <div className="relative mb-3">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search song or artist…"
          className="w-full rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-lg text-white placeholder:text-white/30 outline-none focus:border-(--color-gold-500)/60"
        />
        {searching && <div className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-white/30">…</div>}
      </div>

      <ul className="flex-1 space-y-2 overflow-y-auto">
        {results.map((song) => (
          <li key={song.id}>
            <button
              onClick={() => openSong(song)}
              className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-left active:bg-white/10"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-white">{song.title}</div>
                <div className="truncate text-sm text-white/40">
                  {song.artist}
                  {song.genre ? ` · ${song.genre}` : ""}
                </div>
              </div>
              <span className="ml-3 shrink-0 rounded-full bg-(--color-gold-500)/15 px-3 py-1 text-xs font-medium text-(--color-gold-400)">
                Request
              </span>
            </button>
          </li>
        ))}
        {query.trim() && !searching && results.length === 0 && (
          <li className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-white/40">
            No matches in our karaoke library for &quot;{query}&quot;. Ask a staff member if you don&apos;t see your song.
          </li>
        )}
        {!query.trim() && (
          <li className="px-2 py-8 text-center text-sm text-white/30">Start typing to search the karaoke library.</li>
        )}
      </ul>

      {selectedSong && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/60" onClick={() => setSelectedSong(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t border-white/10 bg-(--color-ink-900) p-5 pb-8"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15" />
            <div className="mb-1 text-lg font-semibold text-white">{selectedSong.title}</div>
            <div className="mb-4 text-sm text-white/40">{selectedSong.artist}</div>

            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-white/40">Singer name</label>
            <input
              autoFocus
              value={singerName}
              onChange={(e) => setSingerName(e.target.value)}
              placeholder="Who's singing?"
              maxLength={60}
              className="mb-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder:text-white/30 outline-none focus:border-(--color-gold-500)/60"
            />

            {submitError && <p className="mb-3 text-sm text-rose-400">{submitError}</p>}

            <button
              onClick={submit}
              disabled={submitting}
              className="w-full rounded-xl bg-(--color-gold-500) py-4 text-center font-semibold text-black disabled:opacity-50"
            >
              {submitting ? "Sending…" : "Submit Request"}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center px-6 text-center text-white/60">{children}</div>;
}
