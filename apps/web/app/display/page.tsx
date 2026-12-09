"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DisplaySnapshotDTO, PlaybackCommand } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { getApiBase } from "@/lib/apiBase";
import { getSocket } from "@/lib/socket";
import { useVenue } from "@/lib/useVenue";
import { api } from "@/lib/api";

const PROGRESS_EMIT_INTERVAL_MS = 1000;

export default function DisplayPage() {
  const { venue } = useVenue();
  const [snapshot, setSnapshot] = useState<DisplaySnapshotDTO | null>(null);
  const [fullscreenHint, setFullscreenHint] = useState(true);
  const [promoIndex, setPromoIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastEmitRef = useRef(0);
  const currentEntryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!venue) return;
    api
      .get<DisplaySnapshotDTO>("/api/display")
      .then(setSnapshot)
      .catch(() => undefined);

    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId: venue.id, role: "display" });
    const onSnapshot = (snap: DisplaySnapshotDTO) => setSnapshot(snap);
    const onCommand = (command: PlaybackCommand) => applyCommand(command);
    if (socket.connected) join();
    socket.on("connect", join);
    socket.on(SOCKET_EVENTS.DISPLAY_SNAPSHOT, onSnapshot);
    socket.on(SOCKET_EVENTS.PLAYBACK_COMMAND, onCommand);
    return () => {
      socket.off("connect", join);
      socket.off(SOCKET_EVENTS.DISPLAY_SNAPSHOT, onSnapshot);
      socket.off(SOCKET_EVENTS.PLAYBACK_COMMAND, onCommand);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue]);

  const applyCommand = useCallback((command: PlaybackCommand) => {
    const video = videoRef.current;
    if (!video) return;
    switch (command.type) {
      case "PAUSE":
        video.pause();
        break;
      case "RESUME":
      case "PLAY":
        video.play().catch(() => undefined);
        break;
      case "STOP":
        video.pause();
        video.currentTime = 0;
        break;
      case "SEEK":
        if (typeof command.seekSeconds === "number") video.currentTime = command.seekSeconds;
        break;
      case "VOLUME":
        if (typeof command.volume === "number") video.volume = Math.min(1, Math.max(0, command.volume / 100));
        break;
      case "MUTE":
        video.muted = true;
        break;
      case "UNMUTE":
        video.muted = false;
        break;
    }
  }, []);

  // Load a new video whenever "now playing" changes to a different queue entry, and autoplay it.
  useEffect(() => {
    const entry = snapshot?.nowPlaying?.queueEntry;
    const video = videoRef.current;
    if (!video) return;
    if (entry && entry.id !== currentEntryIdRef.current) {
      currentEntryIdRef.current = entry.id;
      video.currentTime = 0;
      video.play().catch(() => undefined);
    }
    if (!entry) currentEntryIdRef.current = null;
  }, [snapshot?.nowPlaying?.queueEntry.id]);

  // Idle promo rotation (Phase 2 admin UI will let a venue upload these; the player already supports it).
  useEffect(() => {
    if (!snapshot || snapshot.nowPlaying || snapshot.idlePromotions.length < 2) return;
    const t = setInterval(() => setPromoIndex((i) => (i + 1) % snapshot.idlePromotions.length), 8000);
    return () => clearInterval(t);
  }, [snapshot]);

  function emitProgress() {
    const video = videoRef.current;
    const entryId = currentEntryIdRef.current;
    if (!video || !entryId) return;
    const now = Date.now();
    if (now - lastEmitRef.current < PROGRESS_EMIT_INTERVAL_MS) return;
    lastEmitRef.current = now;
    getSocket().emit(SOCKET_EVENTS.PLAYBACK_PROGRESS, {
      queueEntryId: entryId,
      positionSeconds: video.currentTime,
      durationSeconds: Number.isFinite(video.duration) ? video.duration : null,
    });
  }

  function enterFullscreen() {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    setFullscreenHint(false);
  }

  const branding = snapshot?.branding;
  const nowPlaying = snapshot?.nowPlaying;
  const activePromo = snapshot?.idlePromotions[promoIndex] ?? null;

  return (
    <main
      onClick={enterFullscreen}
      className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-black text-white"
      style={{ ["--venue-accent" as string]: branding?.accentColor ?? "#E6B800" }}
    >
      {nowPlaying ? (
        <>
          <video
            ref={videoRef}
            className="h-full w-full object-contain"
            src={`${getApiBase()}/api/songs/${nowPlaying.queueEntry.song.id}/stream`}
            onTimeUpdate={emitProgress}
            playsInline
            autoPlay
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-8">
            <p className="text-sm font-medium uppercase tracking-widest" style={{ color: branding?.accentColor }}>
              Now Singing
            </p>
            <h1 className="text-4xl font-bold drop-shadow-lg lg:text-6xl">{nowPlaying.queueEntry.singerName}</h1>
            <p className="mt-1 text-xl text-white/70 lg:text-2xl">
              {nowPlaying.queueEntry.song.title} - {nowPlaying.queueEntry.song.artist}
            </p>
          </div>
          {snapshot?.onDeck && (
            <div className="pointer-events-none absolute right-6 top-6 rounded-xl bg-black/50 px-4 py-2 text-right backdrop-blur">
              <p className="text-[10px] uppercase tracking-widest text-white/40">Up Next</p>
              <p className="text-sm font-medium">{snapshot.onDeck.singerName}</p>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center text-center">
          {activePromo ? (
            activePromo.mediaType === "VIDEO" ? (
              <video src={activePromo.mediaUrl} className="h-full w-full object-cover" autoPlay muted loop />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={activePromo.mediaUrl} alt={activePromo.title} className="h-full w-full object-cover" />
            )
          ) : (
            <>
              {branding?.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={branding.logoUrl} alt="" className="mb-6 h-24 w-auto" />
              )}
              <h1 className="text-5xl font-bold tracking-tight lg:text-7xl">{branding?.venueName ?? "GOMOK Karaoke"}</h1>
              {branding?.tagline && <p className="mt-3 text-xl text-white/50 lg:text-2xl">{branding.tagline}</p>}
              <p className="mt-10 text-sm uppercase tracking-[0.3em] text-white/30">Scan the table QR code to request a song</p>
            </>
          )}
        </div>
      )}

      {fullscreenHint && (
        <div className="pointer-events-none absolute bottom-3 right-4 text-[10px] uppercase tracking-widest text-white/20">
          Click anywhere for fullscreen
        </div>
      )}
    </main>
  );
}
