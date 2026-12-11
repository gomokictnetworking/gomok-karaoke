"use client";

import { useEffect, useRef, useState } from "react";
import type { NowPlayingDTO, PlaybackCommand, PlaybackProgressPayload } from "@gomok/shared";
import { getApiBase } from "@/lib/apiBase";
import { applyKeyShift, unlockAudio } from "@/lib/displayPitchShifter";

const PROGRESS_EMIT_INTERVAL_MS = 1000;
const GUIDE_VOCAL_VOLUME = 0.55;
const GUIDE_DRIFT_TOLERANCE_S = 0.25;

export interface PlayerProps {
  nowPlaying: NowPlayingDTO;
  /** Where to resume from when this entry was already playing before a refresh. */
  resumeFromSeconds: number;
  setCommandHandler: (fn: ((c: PlaybackCommand) => void) | null) => void;
  emitProgress: (p: PlaybackProgressPayload) => void;
  onPosition: (positionSeconds: number, durationSeconds: number | null) => void;
  onNeedsGesture: (needed: boolean) => void;
  onMediaError: (message: string | null) => void;
  hidden?: boolean;
}

/**
 * Local library playback (video karaoke or an audio version + lyrics),
 * with tempo (native, pitch-preserving), key shift (AudioWorklet, see
 * displayPitchShifter) and the guide-vocal stem kept in sync on a second
 * element. All of it is driven by values persisted on the queue entry, so a
 * refreshed display comes back exactly as the operator left it.
 */
export default function LocalMediaPlayer({
  nowPlaying,
  resumeFromSeconds,
  setCommandHandler,
  emitProgress,
  onPosition,
  onNeedsGesture,
  onMediaError,
  hidden,
}: PlayerProps) {
  const entry = nowPlaying.queueEntry;
  const version = entry.songVersion;
  const base = getApiBase();
  const src = `${base}/api/songs/${entry.song.id}/stream${version ? `?versionId=${version.id}` : ""}`;
  const guideSrc = version?.hasGuideVocal ? `${base}/api/songs/${entry.song.id}/stream/guide-vocal?versionId=${version.id}` : null;
  const mediaRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLAudioElement>(null);
  const lastEmitRef = useRef(0);
  const resumedRef = useRef(false);
  const [keyShiftBlocked, setKeyShiftBlocked] = useState(false);

  const tempo = entry.tempoPercent / 100;
  const keyShift = version?.keyShiftCapable ? entry.keyShiftSemitones : 0;
  const guideOn = entry.guideVocalEnabled && !!guideSrc;

  // Try to start playing; if the browser blocks unmuted autoplay, play muted and ask for one tap.
  async function startPlayback() {
    const el = mediaRef.current;
    if (!el) return;
    try {
      await el.play();
      onNeedsGesture(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        el.muted = true;
        onNeedsGesture(true);
        await el.play().catch(() => undefined);
      }
    }
  }

  // Transport commands from the operator console.
  useEffect(() => {
    setCommandHandler((command) => {
      const el = mediaRef.current;
      const guide = guideRef.current;
      if (!el) return;
      if (command.queueEntryId && command.queueEntryId !== entry.id) return;
      switch (command.type) {
        case "PAUSE":
          el.pause();
          guide?.pause();
          break;
        case "RESUME":
        case "PLAY":
          void startPlayback();
          break;
        case "STOP":
          el.pause();
          guide?.pause();
          break;
        case "SEEK":
          if (typeof command.seekSeconds === "number") el.currentTime = Math.max(0, command.seekSeconds);
          break;
        case "VOLUME":
          if (typeof command.volume === "number") {
            const v = Math.min(1, Math.max(0, command.volume / 100));
            el.volume = v;
            if (guide) guide.volume = v * GUIDE_VOCAL_VOLUME;
          }
          break;
        case "MUTE":
          el.muted = true;
          if (guide) guide.muted = true;
          break;
        case "UNMUTE":
          el.muted = false;
          if (guide) guide.muted = false;
          void unlockAudio();
          break;
      }
    });
    return () => setCommandHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, setCommandHandler]);

  // Tempo: native and pitch-preserving on both elements.
  useEffect(() => {
    for (const el of [mediaRef.current, guideRef.current]) {
      if (!el) continue;
      el.preservesPitch = true;
      el.playbackRate = tempo;
    }
  }, [tempo, guideOn]);

  // Key shift through the AudioWorklet graph.
  useEffect(() => {
    let cancelled = false;
    applyKeyShift([mediaRef.current, guideRef.current], keyShift).then((ok) => {
      if (!cancelled) setKeyShiftBlocked(!ok && keyShift !== 0);
    });
    return () => {
      cancelled = true;
    };
  }, [keyShift, guideOn]);

  useEffect(() => {
    if (keyShiftBlocked) onNeedsGesture(true);
  }, [keyShiftBlocked, onNeedsGesture]);

  // When a tap unlocks audio, retry the key shift.
  useEffect(() => {
    if (!keyShiftBlocked) return;
    const retry = () => applyKeyShift([mediaRef.current, guideRef.current], keyShift).then((ok) => ok && setKeyShiftBlocked(false));
    window.addEventListener("pointerdown", retry);
    window.addEventListener("keydown", retry);
    return () => {
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("keydown", retry);
    };
  }, [keyShiftBlocked, keyShift]);

  // Guide vocal follows the main element.
  useEffect(() => {
    const guide = guideRef.current;
    const el = mediaRef.current;
    if (!guide || !el) return;
    guide.volume = el.volume * GUIDE_VOCAL_VOLUME;
    guide.muted = el.muted;
    if (guideOn && !el.paused) {
      guide.currentTime = el.currentTime;
      guide.play().catch(() => undefined);
    } else {
      guide.pause();
    }
  }, [guideOn]);

  function syncGuide() {
    const guide = guideRef.current;
    const el = mediaRef.current;
    if (!guide || !el || !guideOn) return;
    if (Math.abs(guide.currentTime - el.currentTime) > GUIDE_DRIFT_TOLERANCE_S) guide.currentTime = el.currentTime;
    if (el.paused && !guide.paused) guide.pause();
    if (!el.paused && guide.paused) guide.play().catch(() => undefined);
  }

  function handleTimeUpdate() {
    const el = mediaRef.current;
    if (!el) return;
    const duration = Number.isFinite(el.duration) ? el.duration : null;
    onPosition(el.currentTime, duration);
    syncGuide();
    const now = Date.now();
    if (now - lastEmitRef.current < PROGRESS_EMIT_INTERVAL_MS) return;
    lastEmitRef.current = now;
    emitProgress({ queueEntryId: entry.id, positionSeconds: el.currentTime, durationSeconds: duration });
  }

  function handleLoadedMetadata() {
    const el = mediaRef.current;
    if (!el) return;
    onMediaError(null);
    el.preservesPitch = true;
    el.playbackRate = tempo;
    if (!resumedRef.current) {
      resumedRef.current = true;
      const duration = Number.isFinite(el.duration) ? el.duration : Infinity;
      if (resumeFromSeconds > 2 && resumeFromSeconds < duration - 3) el.currentTime = resumeFromSeconds;
    }
    void startPlayback();
  }

  function handleEnded() {
    const el = mediaRef.current;
    if (!el) return;
    guideRef.current?.pause();
    const duration = Number.isFinite(el.duration) ? el.duration : null;
    emitProgress({ queueEntryId: entry.id, positionSeconds: duration ?? el.currentTime, durationSeconds: duration });
  }

  return (
    <>
      <video
        ref={mediaRef}
        key={src}
        src={src}
        crossOrigin="anonymous"
        className={`absolute inset-0 h-full w-full bg-black object-contain transition-opacity duration-1000 ${hidden ? "opacity-0" : "opacity-100"}`}
        playsInline
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onSeeked={syncGuide}
        onPlay={syncGuide}
        onPause={syncGuide}
        onEnded={handleEnded}
        onError={() => onMediaError("This song's media file couldn't be loaded.")}
      />
      {guideSrc && <audio ref={guideRef} key={guideSrc} src={guideSrc} crossOrigin="anonymous" preload="auto" />}
    </>
  );
}
