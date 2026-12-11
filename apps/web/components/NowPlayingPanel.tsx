"use client";

import { useEffect, useState } from "react";
import type { NowPlayingDTO } from "@gomok/shared";
import { sendPlaybackCommand, useLivePlaybackProgress } from "@/lib/useQueue";
import { queueActions } from "@/lib/queueActions";
import PerformanceControls, { versionSummary } from "./operator/PerformanceControls";
import { Badge, errorMessage, formatClock } from "./operator/ui";

const MODE_LABEL: Record<string, string> = {
  VIDEO_ONLY: "Video",
  AUDIO_LYRICS_SYNCED: "Audio + synced lyrics",
  AUDIO_LYRICS_PLAIN: "Audio + lyrics",
};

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
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const liveProgress = useLivePlaybackProgress();
  const entryId = nowPlaying?.queueEntry.id;

  useEffect(() => {
    setPaused(false);
    setVolume(nowPlaying?.playbackState.volume ?? 80);
    setMuted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);

  async function endCurrent(action: "complete" | "skip") {
    if (!nowPlaying) return;
    setBusy(true);
    try {
      sendPlaybackCommand({ type: "STOP", queueEntryId: nowPlaying.queueEntry.id });
      await queueActions[action](nowPlaying.queueEntry.id);
    } catch (err) {
      onError(errorMessage(err, "Could not update playback"));
    } finally {
      setBusy(false);
    }
  }

  if (!nowPlaying) {
    return (
      <section className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-8 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-2xl text-white/30">♪</div>
        <p className="text-lg font-medium tracking-tight text-white/70">The stage is quiet</p>
        <p className="mt-1 text-sm text-white/35">Press ▶ Play on a queued singer to start the show.</p>
      </section>
    );
  }

  const { queueEntry } = nowPlaying;
  const live = liveProgress && liveProgress.queueEntryId === queueEntry.id ? liveProgress : null;
  const displayAlive = !!live && now - live.receivedAt < 6000;
  const duration = live?.durationSeconds ?? nowPlaying.playbackState.durationSeconds ?? queueEntry.song.durationSeconds ?? 0;
  const position = live ? live.positionSeconds : nowPlaying.playbackState.positionSeconds;
  const remaining = Math.max(0, duration - position);
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;
  const ended = duration > 0 && remaining < 1.5 && !!live;

  return (
    <section className="relative flex flex-col overflow-hidden rounded-2xl border border-(--color-gold-500)/25 bg-gradient-to-br from-(--color-gold-500)/[0.10] via-(--color-ink-900) to-(--color-ink-950) p-5 shadow-[0_30px_60px_-30px_rgba(230,184,0,0.25)]">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-(--color-gold-400)">
          <span className="live-pulse h-2 w-2 rounded-full bg-(--color-gold-500)" /> Now playing
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-white/40">
          <span className={`h-1.5 w-1.5 rounded-full ${displayAlive ? "bg-emerald-400" : "bg-white/25"}`} />
          {displayAlive ? "Display playing" : "Waiting for display"}
        </div>
      </div>
      <h2 className="truncate text-3xl font-semibold tracking-tight text-white">{queueEntry.song.title}</h2>
      <p className="truncate text-white/50">{queueEntry.song.artist}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-white/55">
        <span>
          <span className="text-white/35">Singer</span> <span className="font-medium text-white">{queueEntry.singerName}</span>
          {queueEntry.participantNames.length > 0 && <span className="text-white/50"> + {queueEntry.participantNames.join(", ")}</span>}
        </span>
        {queueEntry.tableLabel && <span className="text-white/45">{queueEntry.tableLabel}</span>}
        <Badge>{versionSummary(queueEntry.songVersion)}</Badge>
        <Badge>{MODE_LABEL[nowPlaying.playbackMode] ?? nowPlaying.playbackMode}</Badge>
        {queueEntry.stationName && <Badge>{queueEntry.stationName}</Badge>}
      </div>
      {queueEntry.privateNote && <p className="mt-2 text-sm italic text-white/55">“{queueEntry.privateNote}”</p>}

      <div className="mt-5">
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-(--color-gold-500) transition-[width] duration-700 ease-linear" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          aria-label="Seek"
          disabled={!canManage}
          min={0}
          max={Math.max(duration, 1)}
          step={1}
          value={Math.min(position, duration)}
          onChange={(e) => sendPlaybackCommand({ type: "SEEK", queueEntryId: queueEntry.id, seekSeconds: Number(e.target.value) })}
          className="relative -mt-2.5 h-3 w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-default"
        />
        <div className="mt-0.5 flex justify-between text-xs tabular-nums text-white/40">
          <span>{formatClock(position)}</span>
          <span>{ended ? "Ended on display" : `-${formatClock(remaining)}`}</span>
        </div>
      </div>

      {ended && canManage && (
        <div className="mt-3 rounded-xl border border-(--color-gold-500)/25 bg-(--color-gold-500)/[0.06] px-3 py-2 text-sm text-(--color-gold-400)">
          The track has finished on the display. Mark it completed to move on.
        </div>
      )}

      {canManage && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <TransportButton
              onClick={() => {
                const next = !paused;
                setPaused(next);
                sendPlaybackCommand({ type: next ? "PAUSE" : "RESUME", queueEntryId: queueEntry.id });
              }}
              variant="primary"
            >
              {paused ? "▶ Resume" : "❚❚ Pause"}
            </TransportButton>
            <TransportButton onClick={() => sendPlaybackCommand({ type: "SEEK", queueEntryId: queueEntry.id, seekSeconds: 0 })}>
              ⟲ Restart
            </TransportButton>
            <TransportButton disabled={busy} onClick={() => endCurrent("skip")}>
              Skip
            </TransportButton>
            <TransportButton disabled={busy} onClick={() => endCurrent("complete")} variant="gold">
              ✓ Completed
            </TransportButton>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={() => {
                const next = !muted;
                setMuted(next);
                sendPlaybackCommand({ type: next ? "MUTE" : "UNMUTE", queueEntryId: queueEntry.id });
              }}
              className={`w-14 rounded-lg px-2 py-1 text-xs transition-colors ${muted ? "bg-rose-500/15 text-rose-200" : "bg-white/[0.05] text-white/60 hover:text-white"}`}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? "Muted" : "Mute"}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                sendPlaybackCommand({ type: "VOLUME", queueEntryId: queueEntry.id, volume: v });
              }}
              className="h-1.5 flex-1 accent-(--color-gold-500)"
            />
            <span className="w-8 text-right text-xs tabular-nums text-white/40">{volume}</span>
          </div>

          <div className="mt-5 border-t border-white/[0.07] pt-4">
            <PerformanceControls entry={queueEntry} onError={onError} />
          </div>
        </>
      )}
    </section>
  );
}

function TransportButton({
  children,
  onClick,
  disabled,
  variant = "ghost",
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  variant?: "ghost" | "primary" | "gold";
}) {
  const styles = {
    ghost: "border border-white/12 bg-white/[0.05] text-white hover:bg-white/10",
    primary: "bg-white text-black hover:bg-white/90",
    gold: "bg-(--color-gold-500) text-black hover:bg-(--color-gold-400)",
  }[variant];
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 active:scale-[0.97] disabled:opacity-40 ${styles}`}
    >
      {children}
    </button>
  );
}
