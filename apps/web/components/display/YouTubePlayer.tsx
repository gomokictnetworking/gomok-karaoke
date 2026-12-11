"use client";

import { useEffect, useRef } from "react";
import type { PlayerProps } from "./LocalMediaPlayer";

/* Minimal typing for the parts of the YouTube IFrame Player API used here. */
interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(v: number): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: (e: { data: number }) => void;
        onAutoplayBlocked?: () => void;
      };
    }
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_TIMEOUT_MS = 12_000;
let apiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise<YTNamespace>((resolve, reject) => {
      const timer = setTimeout(() => {
        apiPromise = null;
        reject(new Error("timeout"));
      }, API_TIMEOUT_MS);
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        clearTimeout(timer);
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        clearTimeout(timer);
        apiPromise = null;
        reject(new Error("load failed"));
      };
      document.head.appendChild(script);
    });
  }
  return apiPromise;
}

const YT_ERRORS: Record<number, string> = {
  2: "The YouTube video id is invalid.",
  5: "YouTube can't play this video in this browser.",
  100: "This YouTube video was removed or made private.",
  101: "The owner doesn't allow this video to be embedded.",
  150: "The owner doesn't allow this video to be embedded.",
};

/** YouTube-streamed versions (ONLINE_APPROVED songs): embedded, never downloaded. */
export default function YouTubePlayer({
  nowPlaying,
  resumeFromSeconds,
  setCommandHandler,
  emitProgress,
  onPosition,
  onNeedsGesture,
  onMediaError,
}: PlayerProps) {
  const entry = nowPlaying.queueEntry;
  const videoId = entry.songVersion?.youtubeVideoId ?? null;
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const tempo = entry.tempoPercent / 100;
  const tempoRef = useRef(tempo);
  tempoRef.current = tempo;

  useEffect(() => {
    if (!videoId || !hostRef.current) {
      onMediaError("This YouTube song has no video attached.");
      return;
    }
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    const mount = document.createElement("div");
    hostRef.current.appendChild(mount);

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        playerRef.current = new YT.Player(mount, {
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            disablekb: 1,
            start: resumeFromSeconds > 2 ? Math.floor(resumeFromSeconds) : 0,
          },
          events: {
            onReady: (e) => {
              onMediaError(null);
              e.target.setPlaybackRate(tempoRef.current);
              e.target.playVideo();
              poll = setInterval(() => {
                const p = playerRef.current;
                if (!p) return;
                const pos = p.getCurrentTime();
                const dur = p.getDuration() || null;
                onPosition(pos, dur);
                emitProgress({ queueEntryId: entry.id, positionSeconds: pos, durationSeconds: dur });
              }, 1000);
            },
            onAutoplayBlocked: () => onNeedsGesture(true),
            onStateChange: (e) => {
              if (e.data === 1) onNeedsGesture(false);
            },
            onError: (e) => onMediaError(YT_ERRORS[e.data] ?? "YouTube playback failed."),
          },
        });
      })
      .catch(() => !cancelled && onMediaError("YouTube can't be reached from this display (check the venue's internet connection)."));

    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
      playerRef.current?.destroy();
      playerRef.current = null;
      mount.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, entry.id]);

  useEffect(() => {
    playerRef.current?.setPlaybackRate(tempo);
  }, [tempo]);

  useEffect(() => {
    setCommandHandler((command) => {
      const p = playerRef.current;
      if (!p) return;
      if (command.queueEntryId && command.queueEntryId !== entry.id) return;
      switch (command.type) {
        case "PAUSE":
        case "STOP":
          p.pauseVideo();
          break;
        case "RESUME":
        case "PLAY":
          p.playVideo();
          break;
        case "SEEK":
          if (typeof command.seekSeconds === "number") p.seekTo(command.seekSeconds, true);
          break;
        case "VOLUME":
          if (typeof command.volume === "number") p.setVolume(command.volume);
          break;
        case "MUTE":
          p.mute();
          break;
        case "UNMUTE":
          p.unMute();
          break;
      }
    });
    return () => setCommandHandler(null);
  }, [entry.id, setCommandHandler]);

  return <div ref={hostRef} className="absolute inset-0 bg-black [&_iframe]:h-full [&_iframe]:w-full" />;
}
