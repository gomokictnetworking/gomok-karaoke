"use client";

import { useEffect, useState } from "react";
import type { NowPlayingDTO } from "@gomok/shared";
import { sendPlaybackCommand, useLivePlaybackProgress } from "@/lib/useQueue";
import { queueActions } from "@/lib/queueActions";
import { ApiError } from "@/lib/api";

function fmt(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function NowPlayingPanel({
  nowPlaying,
  canManage,
  onError,
}: {
  nowPlaying: NowPlayingDTO | null;
  canManage: boolean;
  onError: (message: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const liveProgress = useLivePlaybackProgress();

  useEffect(() => {
    setPaused(false);
    setVolume(nowPlaying?.playbackState.volume ?? 80);
    setMuted(false);
  }, [nowPlaying?.queueEntry.id]);

  async function endCurrent(action: "complete" | "skip") {
    if (!nowPlaying) return;
    try {
      sendPlaybackCommand({ type: "STOP", queueEntryId: nowPlaying.queueEntry.id });
      await queueActions[action](nowPlaying.queueEntry.id);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not update playback");
    }
  }

  if (!nowPlaying) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
        <p className="text-white/40">Nothing playing right now</p>
        <p className="mt-1 text-xs text-white/25">Press ▶ Play on a queued singer to start</p>
      </div>
    );
  }

  const { queueEntry } = nowPlaying;
  const duration = liveProgress?.durationSeconds ?? nowPlaying.playbackState.durationSeconds ?? queueEntry.song.durationSeconds ?? 0;
  const position = liveProgress && liveProgress.queueEntryId === queueEntry.id ? liveProgress.positionSeconds : nowPlaying.playbackState.positionSeconds;
  const remaining = Math.max(0, duration - position);
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-(--color-gold-500)/25 bg-(--color-gold-500)/[0.06] p-5">
      <div className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-(--color-gold-400)">
        <span className="h-2 w-2 rounded-full bg-(--color-gold-500) live-pulse" /> Now Playing
      </div>
      <h2 className="truncate text-2xl font-semibold text-white">{queueEntry.song.title}</h2>
      <p className="truncate text-white/50">{queueEntry.song.artist}</p>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/60">
        <span>
          🎤 <span className="text-white">{queueEntry.singerName}</span>
        </span>
        {queueEntry.tableLabel && <span>📍 {queueEntry.tableLabel}</span>}
        <span>⏱ {fmt(duration)}</span>
      </div>

      <div className="mt-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-(--color-gold-500) transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-xs text-white/40">
          <span>{fmt(position)}</span>
          <span>-{fmt(remaining)}</span>
        </div>
      </div>

      {canManage && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <BigButton
              onClick={() => {
                const next = !paused;
                setPaused(next);
                sendPlaybackCommand({ type: next ? "PAUSE" : "RESUME", queueEntryId: queueEntry.id });
              }}
            >
              {paused ? "▶ Resume" : "⏸ Pause"}
            </BigButton>
            <BigButton onClick={() => endCurrent("skip")} variant="ghost">
              ⏭ Skip
            </BigButton>
            <BigButton onClick={() => endCurrent("complete")} variant="success">
              ✓ Mark Completed
            </BigButton>
            <BigButton onClick={() => window.open("/display", "gomok-display", "noopener")} variant="ghost">
              ⛶ Fullscreen Output
            </BigButton>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={() => {
                const next = !muted;
                setMuted(next);
                sendPlaybackCommand({ type: next ? "MUTE" : "UNMUTE", queueEntryId: queueEntry.id });
              }}
              className="text-lg text-white/70"
              aria-label="Mute"
            >
              {muted ? "🔇" : "🔊"}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                sendPlaybackCommand({ type: "VOLUME", queueEntryId: queueEntry.id, volume: v });
              }}
              className="h-2 flex-1 accent-(--color-gold-500)"
            />
            <span className="w-8 text-right text-xs text-white/40">{volume}</span>
          </div>

          <div className="mt-2 flex items-center gap-3">
            <span className="text-xs text-white/30">Seek</span>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 1)}
              value={Math.min(position, duration)}
              onChange={(e) =>
                sendPlaybackCommand({ type: "SEEK", queueEntryId: queueEntry.id, seekSeconds: Number(e.target.value) })
              }
              className="h-2 flex-1 accent-white/60"
            />
          </div>
        </>
      )}
    </div>
  );
}

function BigButton({
  children,
  onClick,
  variant = "default",
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: "default" | "ghost" | "success";
}) {
  const styles = {
    default: "bg-white text-black",
    ghost: "border border-white/15 bg-white/5 text-white",
    success: "bg-emerald-500 text-black",
  }[variant];
  return (
    <button onClick={onClick} className={`rounded-xl px-4 py-3 text-sm font-semibold ${styles}`}>
      {children}
    </button>
  );
}
