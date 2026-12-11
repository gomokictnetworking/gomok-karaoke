"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { CreateRequestResponse, PublicQueueSnapshotDTO, RequestStationDTO, SongDTO } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { api } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useVenue } from "@/lib/useVenue";
import { formatWait, useApiData } from "@/lib/customerApi";
import SongBrowser from "@/components/customer/SongBrowser";
import RequestSheet from "@/components/customer/RequestSheet";
import { Empty, ErrorBox, Skeleton, cardClass, focusRing } from "@/components/customer/ui";
import { IconCheck, IconChevronRight, IconClock, IconMic, IconQueue } from "@/components/customer/icons";

const STATION_KEY = "gomok:requestStationId";
const IDLE_RESET_MS = 90_000;
const CONFIRM_RESET_S = 10;

/**
 * Request Station: a shared touch kiosk in the venue (configured by an admin
 * under Request Stations, optionally tied to a table). Requests carry the
 * station's name - and its table, if it has one - so the host knows where
 * they came from. Nothing is remembered between singers, and the screen
 * resets itself after a request or when left idle.
 */
export default function StationClient() {
  const router = useRouter();
  const idParam = useSearchParams().get("id");
  const { venue, error: venueError } = useVenue();
  const stations = useApiData<{ stations: RequestStationDTO[] }>(venue ? "/api/public/request-stations" : null);
  const [stationId, setStationId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setStationId(idParam ?? localStorage.getItem(STATION_KEY));
    setReady(true);
  }, [idParam]);

  const station = stations.data?.stations.find((s) => s.id === stationId) ?? null;

  function choose(id: string | null) {
    if (id) localStorage.setItem(STATION_KEY, id);
    else localStorage.removeItem(STATION_KEY);
    setStationId(id);
    router.replace(id ? `/station?id=${id}` : "/station");
  }

  if (venueError) return <Shell><ErrorBox message="Can't reach the karaoke system. Ask a staff member to check the venue PC." /></Shell>;
  if (!venue || !ready || (!stations.data && !stations.error)) return <Shell><Skeleton className="h-24 rounded-2xl" /></Shell>;
  if (stations.error && !stations.data) return <Shell><ErrorBox message={stations.error} onRetry={stations.reload} /></Shell>;

  if (!station) {
    const list = stations.data!.stations;
    return (
      <Shell>
        <p className="text-sm uppercase tracking-[0.16em] text-white/40">{venue.name}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-white">Set up this Request Station</h1>
        <p className="mt-2 text-lg text-white/50">
          {stationId ? "That station no longer exists. " : ""}Choose which station this screen is.
        </p>
        <div className="mt-8">
          {list.length === 0 ? (
            <Empty icon={<IconMic />} title="No request stations yet">
              A venue admin can add stations in the Admin panel, then open this page on the kiosk.
            </Empty>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {list.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => choose(s.id)}
                    className={`${cardClass} flex w-full items-center gap-4 p-6 text-left transition duration-150 hover:border-(--color-gold-500)/40 active:scale-[0.98] ${focusRing}`}
                  >
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400)">
                      <IconMic className="h-6 w-6" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-2xl font-medium text-white">{s.name}</span>
                      <span className="block text-base text-white/45">{s.tableLabel ?? "Not tied to a table"}</span>
                    </span>
                    <IconChevronRight className="h-6 w-6 text-white/30" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Shell>
    );
  }

  return <Kiosk venue={venue} station={station} onChangeStation={() => choose(null)} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-8 py-12">{children}</main>;
}

function Kiosk({
  venue,
  station,
  onChangeStation,
}: {
  venue: { id: string; name: string };
  station: RequestStationDTO;
  onChangeStation: () => void;
}) {
  const [session, setSession] = useState(0); // bump to wipe the screen for the next singer
  const [song, setSong] = useState<SongDTO | null>(null);
  const [done, setDone] = useState<{ res: CreateRequestResponse; song: SongDTO; singer: string } | null>(null);
  const [countdown, setCountdown] = useState(CONFIRM_RESET_S);
  const [queue, setQueue] = useState<PublicQueueSnapshotDTO | null>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    setSong(null);
    setDone(null);
    setSession((s) => s + 1);
    window.scrollTo({ top: 0 });
  }, []);

  // Idle reset: a walk-away customer's half-finished search shouldn't greet the next person.
  useEffect(() => {
    const arm = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(reset, IDLE_RESET_MS);
    };
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      events.forEach((e) => window.removeEventListener(e, arm));
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [reset]);

  useEffect(() => {
    if (!done) return;
    setCountdown(CONFIRM_RESET_S);
    const t = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [done]);

  useEffect(() => {
    if (done && countdown <= 0) reset();
  }, [countdown, done, reset]);

  useEffect(() => {
    api
      .get<PublicQueueSnapshotDTO>("/api/requests/public-queue")
      .then(setQueue)
      .catch(() => undefined);
    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId: venue.id, role: "customer", tableCode: station.tableCode });
    socket.on("connect", join);
    socket.on(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, setQueue);
    if (socket.connected) join();
    return () => {
      socket.off("connect", join);
      socket.off(SOCKET_EVENTS.QUEUE_PUBLIC_SNAPSHOT, setQueue);
    };
  }, [venue.id, station.tableCode]);

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col overflow-x-hidden px-8 pb-10 pt-8">
      <header className="mb-6 flex items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="text-sm uppercase tracking-[0.18em] text-(--color-gold-400)">{station.name}</p>
          <h1 className="mt-1 truncate text-4xl font-semibold tracking-tight text-white">Pick a song</h1>
          <p className="mt-1 text-lg text-white/45">{venue.name}</p>
        </div>
        {queue && (
          <div className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-5 py-3 text-lg text-white/70">
            <IconQueue className="h-5 w-5" /> {queue.pendingCount} in queue
          </div>
        )}
      </header>

      {queue?.nowPlaying && (
        <div className={`${cardClass} mb-6 flex items-center gap-4 p-5`}>
          <span className="live-pulse flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-(--color-gold-500) text-black">
            <IconMic className="h-5 w-5" />
          </span>
          <p className="min-w-0 truncate text-xl text-white">
            <span className="text-white/45">Now singing </span>
            {queue.nowPlaying.singerName} <span className="text-white/45">·</span> {queue.nowPlaying.songTitle}
          </p>
        </div>
      )}

      <SongBrowser key={session} size="kiosk" onPick={setSong} />

      <footer className="mt-auto flex justify-end pt-10">
        <button onClick={onChangeStation} className={`rounded-lg text-sm text-white/20 transition-colors duration-150 hover:text-white/60 ${focusRing}`}>
          Change station
        </button>
      </footer>

      {song && !done && (
        <RequestSheet
          key={`${session}-${song.id}`}
          size="kiosk"
          song={song}
          tableCode={station.tableCode}
          stationName={station.name}
          onClose={() => setSong(null)}
          onSubmitted={(res, singer) => {
            setDone({ res, song, singer });
            setSong(null);
          }}
        />
      )}

      {done && (
        <div role="dialog" aria-modal="true" aria-labelledby="station-done" className="fixed inset-0 z-40 flex items-center justify-center bg-(--color-ink-950)/95 px-8 backdrop-blur">
          <div className="w-full max-w-xl text-center">
            <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-(--color-gold-500) text-black shadow-[0_0_80px_-10px_rgba(230,184,0,0.6)]">
              <IconCheck className="h-12 w-12" />
            </span>
            <h2 id="station-done" className="mt-8 text-5xl font-semibold tracking-tight text-white">
              You&apos;re on, {done.singer.split(" ")[0]}!
            </h2>
            <p className="mt-3 text-2xl text-white/60">{done.song.title}</p>
            <p className="mt-6 flex items-center justify-center gap-2 text-xl text-white/50">
              <IconClock className="h-6 w-6" />
              {done.res.awaitingApproval || done.res.position === null
                ? "The host will review your request shortly."
                : `Number ${done.res.position} in the queue - ${formatWait(done.res.estimatedWaitSeconds ?? 0)}.`}
            </p>
            <button
              onClick={reset}
              className={`mt-12 w-full rounded-2xl bg-(--color-gold-500) py-6 text-2xl font-semibold text-black transition duration-150 hover:bg-(--color-gold-400) active:scale-[0.98] ${focusRing}`}
            >
              Next singer
            </button>
            <p className="mt-4 text-base text-white/30">This screen resets in {Math.max(0, countdown)}s</p>
          </div>
        </div>
      )}
    </main>
  );
}
