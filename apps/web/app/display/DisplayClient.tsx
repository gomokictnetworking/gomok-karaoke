"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useVenue } from "@/lib/useVenue";
import { readStoredDisplayToken, storeDisplayToken, useDisplayFeed } from "@/lib/displayFeed";
import { unlockAudio } from "@/lib/displayPitchShifter";
import Fade, { BroadcastKeyframes } from "@/components/display/Fade";
import LocalMediaPlayer from "@/components/display/LocalMediaPlayer";
import YouTubePlayer from "@/components/display/YouTubePlayer";
import LyricsOverlay from "@/components/display/LyricsOverlay";
import IdleScreen from "@/components/display/IdleScreen";
import PairingScreen from "@/components/display/PairingScreen";
import VotingOverlay, { shouldShowVoting } from "@/components/display/VotingOverlay";
import { AnnouncementOverlay, AudioBackdrop, EmergencyScreen, LowerThird, StatusChip, UpNextCard } from "@/components/display/StageOverlays";

export default function DisplayClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlToken = searchParams.get("token") ?? searchParams.get("displayToken");
  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const { venue, error: venueError } = useVenue();

  // A pairing link's ?token= wins and is remembered, so the TV survives refreshes and reboots without it.
  useEffect(() => {
    if (urlToken) {
      storeDisplayToken(urlToken);
      setToken(urlToken);
    } else {
      setToken(readStoredDisplayToken());
    }
    setTokenReady(true);
  }, [urlToken]);

  const feed = useDisplayFeed(tokenReady ? (venue?.id ?? null) : null, token);
  const { snapshot, status, deniedReason, voting, clockOffsetMs, setCommandHandler, emitProgress } = feed;

  const [position, setPosition] = useState({ seconds: 0, duration: null as number | null });
  const [needsGesture, setNeedsGesture] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cursorHidden, setCursorHidden] = useState(false);
  const resumeRef = useRef<{ entryId: string; seconds: number } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Hide the cursor on an idle TV.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setCursorHidden(false);
      clearTimeout(t);
      t = setTimeout(() => setCursorHidden(true), 3000);
    };
    wake();
    window.addEventListener("mousemove", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", wake);
    };
  }, []);

  // An unattended TV that booted before the server: keep retrying until it answers.
  useEffect(() => {
    if (!venueError || snapshot) return;
    const t = setTimeout(() => window.location.reload(), 15_000);
    return () => clearTimeout(t);
  }, [venueError, snapshot]);

  const nowPlaying = snapshot?.nowPlaying ?? null;
  const entryId = nowPlaying?.queueEntry.id ?? null;

  // Remember where the server says this entry was when we first see it (refresh recovery).
  if (nowPlaying && resumeRef.current?.entryId !== nowPlaying.queueEntry.id) {
    resumeRef.current = { entryId: nowPlaying.queueEntry.id, seconds: nowPlaying.playbackState.positionSeconds };
  }

  useEffect(() => {
    setPosition({ seconds: 0, duration: null });
    setMediaError(null);
    if (!entryId) setNeedsGesture(false);
  }, [entryId]);

  const onPosition = useCallback((seconds: number, duration: number | null) => setPosition({ seconds, duration }), []);
  const onNeedsGesture = useCallback((needed: boolean) => setNeedsGesture(needed), []);
  const onMediaError = useCallback((message: string | null) => setMediaError(message), []);

  function handleTap() {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    void unlockAudio();
    if (needsGesture) {
      document.querySelectorAll("video, audio").forEach((el) => {
        const m = el as HTMLMediaElement;
        m.muted = false;
        void m.play().catch(() => undefined);
      });
      setNeedsGesture(false);
    }
  }

  const accent = snapshot?.branding.accentColor ?? "#E6B800";
  const emergency = !!snapshot?.emergencyStopActive;
  const isYouTube = nowPlaying?.queueEntry.songVersion?.kind === "YOUTUBE_STREAM";
  const isAudioMode = !!nowPlaying && nowPlaying.playbackMode !== "VIDEO_ONLY";
  const isAudioVersion =
    !!nowPlaying && (nowPlaying.queueEntry.songVersion?.kind === "AUDIO_INSTRUMENTAL" || nowPlaying.queueEntry.songVersion?.kind === "AUDIO_ORIGINAL");
  const showVoting = shouldShowVoting(voting, now);
  const calling = snapshot?.announcement.callState === "CALLING";
  const privacy = !!snapshot?.privacyMode;
  const showPairing = tokenReady && (status === "denied" || !token);

  return (
    <main
      onClick={handleTap}
      className={`relative h-screen w-screen overflow-hidden bg-black text-white select-none ${cursorHidden ? "cursor-none" : ""}`}
      style={{ ["--venue-accent" as string]: accent }}
    >
      <BroadcastKeyframes />

      {/* Idle */}
      <Fade show={!nowPlaying} durationMs={1200} className="absolute inset-0">
        <IdleScreen branding={snapshot?.branding ?? null} promotions={snapshot?.idlePromotions ?? []} upNext={snapshot?.upNext ?? []} />
      </Fade>

      {/* Now playing */}
      {nowPlaying && !emergency && (
        <div key={nowPlaying.queueEntry.id} className="absolute inset-0 animate-[rise-in_900ms_ease-out]">
          {(isAudioMode || isAudioVersion) && <AudioBackdrop nowPlaying={nowPlaying} />}
          {isYouTube ? (
            <YouTubePlayer
              nowPlaying={nowPlaying}
              resumeFromSeconds={resumeRef.current?.seconds ?? 0}
              setCommandHandler={setCommandHandler}
              emitProgress={emitProgress}
              onPosition={onPosition}
              onNeedsGesture={onNeedsGesture}
              onMediaError={onMediaError}
            />
          ) : (
            <LocalMediaPlayer
              key={`${nowPlaying.queueEntry.id}-${nowPlaying.queueEntry.songVersion?.id ?? "default"}`}
              nowPlaying={nowPlaying}
              resumeFromSeconds={resumeRef.current?.seconds ?? 0}
              setCommandHandler={setCommandHandler}
              emitProgress={emitProgress}
              onPosition={onPosition}
              onNeedsGesture={onNeedsGesture}
              onMediaError={onMediaError}
              hidden={isAudioMode || isAudioVersion}
            />
          )}
          <LyricsOverlay
            lyrics={nowPlaying.lyrics}
            mode={nowPlaying.playbackMode}
            positionSeconds={position.seconds}
            durationSeconds={position.duration ?? nowPlaying.playbackState.durationSeconds}
            placement={snapshot?.lyricsPosition ?? "BOTTOM"}
          />
          {!isAudioMode && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[35vh] bg-gradient-to-t from-black/70 to-transparent" />}
          <LowerThird nowPlaying={nowPlaying} privacyMode={privacy} />
          {!showVoting && <UpNextCard next={snapshot?.upNext[0] ?? null} />}
          {mediaError && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/85 text-center">
              <p className="text-[1.2vw] font-semibold uppercase tracking-[0.4em] text-(--venue-accent)">One moment</p>
              <p className="mt-[2vh] text-[3vw] font-bold tracking-tight">{nowPlaying.queueEntry.song.title}</p>
              <p className="mt-[1.5vh] max-w-[60vw] text-[1.5vw] text-white/55">{mediaError}</p>
            </div>
          )}
        </div>
      )}

      {/* Stage call */}
      <Fade show={calling && !emergency} className="absolute inset-0 z-30">
        {snapshot && <AnnouncementOverlay announcement={snapshot.announcement} clockOffsetMs={clockOffsetMs} />}
      </Fade>

      {/* Live voting */}
      <Fade show={showVoting && !emergency && !calling} durationMs={900} className="absolute inset-0 z-30">
        {voting && <VotingOverlay voting={voting} compact={!!nowPlaying} />}
      </Fade>

      {/* Emergency stop sits above everything */}
      <Fade show={emergency} durationMs={400} className="absolute inset-0 z-50">
        <EmergencyScreen branding={snapshot?.branding ?? null} />
      </Fade>

      {needsGesture && !showPairing && (
        <div className="absolute bottom-[3vh] left-1/2 z-[55] -translate-x-1/2 animate-pulse rounded-full border border-white/15 bg-black/70 px-5 py-2 text-sm text-white/80 backdrop-blur">
          Tap or click the screen to turn the sound on
        </div>
      )}

      {venueError && !snapshot && (
        <div className="absolute inset-0 z-[65] flex flex-col items-center justify-center bg-black text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.4em] text-(--venue-accent)">Display</p>
          <p className="mt-3 text-3xl font-bold">Can&rsquo;t reach the karaoke server</p>
          <p className="mt-2 text-white/50">Retrying automatically… check the venue PC is on.</p>
        </div>
      )}

      {showPairing && (
        <PairingScreen
          reason={token ? deniedReason : null}
          venueName={snapshot?.branding.venueName ?? venue?.name ?? null}
          onPair={(t) => {
            storeDisplayToken(t);
            setToken(t);
            router.replace(`/display?token=${encodeURIComponent(t)}`);
          }}
        />
      )}

      {!showPairing && <StatusChip status={status} />}
    </main>
  );
}
