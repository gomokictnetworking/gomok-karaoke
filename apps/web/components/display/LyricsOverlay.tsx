"use client";

import { useMemo } from "react";
import type { LyricsDTO, LyricsPosition, PlaybackMode } from "@gomok/shared";
import { getLyricHighlightState, lrcToPlainText, parseLrc } from "@gomok/shared";

const PLACEMENT: Record<LyricsPosition, string> = {
  TOP: "items-start pt-[9vh]",
  CENTER: "items-center",
  BOTTOM: "items-end pb-[16vh]",
};

/**
 * Lyrics for audio-based versions. Synced (LRC) lyrics show the current
 * line large with the next lines fading below it; plain lyrics scroll
 * through the song in proportion to playback progress.
 */
export default function LyricsOverlay({
  lyrics,
  mode,
  positionSeconds,
  durationSeconds,
  placement,
}: {
  lyrics: LyricsDTO | null;
  mode: PlaybackMode;
  positionSeconds: number;
  durationSeconds: number | null;
  placement: LyricsPosition;
}) {
  const cues = useMemo(() => (lyrics && lyrics.format === "LRC" ? parseLrc(lyrics.content) : []), [lyrics]);
  const plainLines = useMemo(() => {
    if (!lyrics) return [];
    const text = lyrics.format === "LRC" ? lrcToPlainText(lyrics.content) : lyrics.content;
    return text.split(/\r?\n/).map((l) => l.trim());
  }, [lyrics]);

  if (!lyrics || mode === "VIDEO_ONLY") return null;

  if (mode === "AUDIO_LYRICS_SYNCED" && cues.length > 0) {
    const { currentIndex, currentLine, upcomingLines } = getLyricHighlightState(cues, positionSeconds, 2);
    const firstCue = cues[0].timeSeconds;
    const intro = currentIndex < 0;
    const countIn = intro ? Math.ceil(firstCue - positionSeconds) : 0;
    const previous = currentIndex > 0 ? cues[currentIndex - 1].text : null;
    return (
      <div className={`pointer-events-none absolute inset-0 z-10 flex justify-center px-[6vw] ${PLACEMENT[placement]}`}>
        <div className="w-full max-w-[80vw] text-center">
          {intro ? (
            <>
              <p className="mb-6 text-[2.2vw] font-medium uppercase tracking-[0.3em] text-white/40">{countIn <= 5 ? "Get ready" : "Intro"}</p>
              {countIn <= 5 && countIn > 0 && <p className="mb-6 text-[6vw] font-bold tabular-nums text-(--venue-accent)">{countIn}</p>}
              <p className="text-[3vw] font-semibold leading-tight text-white/55 [text-shadow:0_4px_30px_rgba(0,0,0,0.9)]">{cues[0].text}</p>
            </>
          ) : (
            <>
              {previous && <p className="mb-[1.6vh] truncate text-[2.2vw] font-medium text-white/25">{previous}</p>}
              <p
                key={currentIndex}
                className="animate-[lyric-in_380ms_ease-out] text-[4.6vw] font-bold leading-[1.1] tracking-tight text-(--venue-accent) [text-shadow:0_6px_40px_rgba(0,0,0,0.95)]"
              >
                {currentLine || "♪"}
              </p>
              {upcomingLines.map((line, i) => (
                <p
                  key={`${currentIndex}-${i}`}
                  className={`mt-[1.8vh] truncate font-semibold leading-tight [text-shadow:0_4px_30px_rgba(0,0,0,0.9)] ${
                    i === 0 ? "text-[3vw] text-white/80" : "text-[2.4vw] text-white/40"
                  }`}
                >
                  {line}
                </p>
              ))}
            </>
          )}
        </div>
      </div>
    );
  }

  // Plain lyrics: a slow scroll paced by song progress.
  const progress = durationSeconds && durationSeconds > 0 ? Math.min(1, positionSeconds / durationSeconds) : 0;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden px-[8vw] [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)]">
      <div
        className="w-full max-w-[70vw] text-center transition-transform duration-1000 ease-linear"
        style={{ transform: `translateY(calc(30vh - ${progress * 100}%))` }}
      >
        {plainLines.map((line, i) =>
          line ? (
            <p key={i} className="my-[1.2vh] text-[2.8vw] font-semibold leading-snug text-white/85 [text-shadow:0_4px_24px_rgba(0,0,0,0.9)]">
              {line}
            </p>
          ) : (
            <div key={i} className="h-[3vh]" />
          )
        )}
      </div>
    </div>
  );
}
