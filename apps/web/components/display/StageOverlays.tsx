"use client";

import { useEffect, useState } from "react";
import type { NowPlayingDTO, SingerAnnouncementDTO, UpcomingSingerDTO, VenueBrandingDTO } from "@gomok/shared";

/** Broadcast-style lower third: big for the first seconds of a song, then a slim name tag. */
export function LowerThird({ nowPlaying, privacyMode }: { nowPlaying: NowPlayingDTO; privacyMode: boolean }) {
  const entry = nowPlaying.queueEntry;
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    setExpanded(true);
    const t = setTimeout(() => setExpanded(false), 12_000);
    return () => clearTimeout(t);
  }, [entry.id]);

  const singers = privacyMode ? null : [entry.singerName, ...entry.participantNames].join(" & ");

  return (
    <div className="pointer-events-none absolute bottom-[6vh] left-[4vw] z-20 max-w-[60vw]">
      <div key={`${entry.id}-${expanded}`} className="animate-[lower-third-in_700ms_cubic-bezier(0.2,0.8,0.2,1)]">
        {expanded ? (
          <div className="flex items-stretch overflow-hidden rounded-r-2xl shadow-[0_30px_60px_-20px_rgba(0,0,0,0.9)]">
            <div className="w-[0.5vw] min-w-[5px] bg-(--venue-accent)" />
            <div className="bg-gradient-to-r from-black/90 via-black/80 to-black/60 px-[2.2vw] py-[2.2vh] backdrop-blur-md">
              <p className="text-[1.1vw] font-semibold uppercase tracking-[0.35em] text-(--venue-accent)">Now singing</p>
              {singers ? (
                <h1 className="mt-[0.6vh] text-[4.2vw] font-bold leading-[1.02] tracking-tight text-white">{singers}</h1>
              ) : (
                <h1 className="mt-[0.6vh] text-[3.4vw] font-bold leading-[1.02] tracking-tight text-white">{entry.song.title}</h1>
              )}
              <p className="mt-[0.8vh] text-[1.7vw] text-white/70">
                {singers ? (
                  <>
                    {entry.song.title} <span className="text-white/40">·</span> {entry.song.artist}
                  </>
                ) : (
                  entry.song.artist
                )}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-[0.8vw] rounded-full bg-black/65 py-[0.8vh] pl-[0.8vw] pr-[1.4vw] backdrop-blur-md">
            <span className="h-[0.8vw] w-[0.8vw] min-h-2 min-w-2 rounded-full bg-(--venue-accent)" />
            <span className="text-[1.3vw] font-semibold text-white">{singers ?? entry.song.title}</span>
            <span className="text-[1.1vw] text-white/50">{singers ? entry.song.title : entry.song.artist}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function upcomingName(u: UpcomingSingerDTO): string {
  return u.singerName || u.tableLabel || "Next singer";
}

/** Small corner card while a song plays. */
export function UpNextCard({ next }: { next: UpcomingSingerDTO | null }) {
  if (!next) return null;
  return (
    <div className="pointer-events-none absolute right-[3vw] top-[4vh] z-20 animate-[rise-in_600ms_ease-out] rounded-2xl border border-white/10 bg-black/55 px-[1.4vw] py-[1.2vh] text-right backdrop-blur-md">
      <p className="text-[0.85vw] font-semibold uppercase tracking-[0.3em] text-white/45">Up next</p>
      <p className="mt-[0.3vh] text-[1.5vw] font-semibold leading-tight text-white">{upcomingName(next)}</p>
      <p className="text-[1vw] text-white/50">{next.songTitle}</p>
    </div>
  );
}

/** Full-screen "to the stage" call with a countdown ring, timed against the server clock. */
export function AnnouncementOverlay({
  announcement,
  clockOffsetMs,
}: {
  announcement: SingerAnnouncementDTO;
  clockOffsetMs: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const calling = announcement.calling;
  if (announcement.callState !== "CALLING" || !calling) return null;

  const total = Math.max(1, announcement.countdownSeconds);
  const elapsed = announcement.calledAt ? (now + clockOffsetMs - new Date(announcement.calledAt).getTime()) / 1000 : 0;
  const left = Math.max(0, Math.ceil(total - elapsed));
  const fraction = Math.min(1, Math.max(0, elapsed / total));
  const r = 54;
  const circumference = 2 * Math.PI * r;

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/80 text-center backdrop-blur-xl">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--venue-accent)_22%,transparent),transparent_60%)]" />
      <p className="relative animate-[rise-in_600ms_ease-out] text-[1.6vw] font-semibold uppercase tracking-[0.5em] text-(--venue-accent)">
        Next to the stage
      </p>
      <h1 className="relative mt-[2vh] animate-[rise-in_800ms_ease-out] text-[8vw] font-black leading-none tracking-tight text-white">
        {upcomingName(calling)}
      </h1>
      <p className="relative mt-[2.5vh] text-[2.2vw] text-white/70">
        {calling.songTitle} <span className="text-white/35">·</span> {calling.artist}
      </p>
      {calling.isFirstTimeSinger && (
        <p className="relative mt-[2vh] rounded-full border border-(--venue-accent)/40 px-[1.4vw] py-[0.6vh] text-[1.1vw] font-medium uppercase tracking-[0.3em] text-(--venue-accent)">
          First time on our stage
        </p>
      )}
      <div className="relative mt-[5vh] h-[16vh] w-[16vh]">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="5" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="var(--venue-accent)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * fraction}
            style={{ transition: "stroke-dashoffset 250ms linear" }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[5vh] font-bold tabular-nums text-white">
          {left > 0 ? left : "♪"}
        </span>
      </div>
    </div>
  );
}

export function EmergencyScreen({ branding }: { branding: VenueBrandingDTO | null }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black text-center">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.06),transparent_60%)]" />
      {branding?.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={branding.logoUrl} alt="" className="relative mb-[5vh] h-[10vh] w-auto opacity-80" />
      )}
      <h1 className="relative text-[7vw] font-black tracking-tight text-white">Please stand by</h1>
      <p className="relative mt-[2vh] text-[2vw] text-white/50">We&rsquo;ll be right back with more karaoke.</p>
      <div className="relative mt-[6vh] h-[2px] w-[20vw] overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/3 animate-[shimmer_2.4s_linear_infinite] bg-[linear-gradient(90deg,transparent,var(--venue-accent),transparent)] bg-[length:200%_100%]" />
      </div>
    </div>
  );
}

/** Cinematic background for audio-only versions, behind the lyrics. */
export function AudioBackdrop({ nowPlaying }: { nowPlaying: NowPlayingDTO }) {
  const song = nowPlaying.queueEntry.song;
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <div className="absolute -inset-[20%] animate-[slow-drift_40s_ease-in-out_infinite] bg-[radial-gradient(circle_at_30%_30%,color-mix(in_srgb,var(--venue-accent)_28%,transparent),transparent_45%),radial-gradient(circle_at_75%_70%,rgba(255,255,255,0.05),transparent_50%)]" />
      {song.thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={song.thumbnailUrl} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-3xl" />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(0,0,0,0.85))]" />
      <div className="absolute left-[4vw] top-[4vh] text-[1vw] font-semibold uppercase tracking-[0.35em] text-white/30">
        {song.title} · {song.artist}
      </div>
    </div>
  );
}

export function StatusChip({ status }: { status: "connecting" | "live" | "offline" | "denied" }) {
  if (status === "live") return null;
  return (
    <div className="pointer-events-none absolute bottom-[2vh] right-[2vw] z-[60] flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-[11px] uppercase tracking-[0.2em] text-white/50 backdrop-blur">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
      {status === "offline" ? "Reconnecting" : "Connecting"}
    </div>
  );
}
