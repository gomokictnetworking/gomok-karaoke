"use client";

import { useEffect, useState } from "react";
import type { AdjustDirection, QueueEntryDTO, SongVersionDTO } from "@gomok/shared";
import { KEY_SHIFT_MAX_SEMITONES, KEY_SHIFT_MIN_SEMITONES, TEMPO_MAX_PERCENT, TEMPO_MIN_PERCENT, TEMPO_DEFAULT_PERCENT } from "@gomok/shared";
import { queueActions, songLookup } from "@/lib/queueActions";
import { errorMessage } from "./ui";

const versionCache = new Map<string, Promise<SongVersionDTO[]>>();

/** Song versions are static during a night; fetch once per song per tab. */
export function useSongVersions(songId: string) {
  const [versions, setVersions] = useState<SongVersionDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let p = versionCache.get(songId);
    if (!p) {
      p = songLookup.versions(songId);
      versionCache.set(songId, p);
      p.catch(() => versionCache.delete(songId));
    }
    p.then((v) => !cancelled && setVersions(v)).catch((err) => !cancelled && setError(errorMessage(err, "Could not load versions")));
    return () => {
      cancelled = true;
    };
  }, [songId]);
  return { versions, error };
}

const KIND_LABEL: Record<string, string> = {
  VIDEO_KARAOKE: "Video",
  AUDIO_INSTRUMENTAL: "Instrumental",
  AUDIO_ORIGINAL: "Original audio",
  YOUTUBE_STREAM: "YouTube",
};

export function versionSummary(v: SongVersionDTO | null): string {
  if (!v) return "Default video";
  return `${v.label} · ${KIND_LABEL[v.kind] ?? v.kind}`;
}

/**
 * Version choice, key, tempo and guide vocal for one queue entry. Every
 * control hits the real endpoint; the server clamps and validates, and the
 * fresh snapshot it broadcasts is what re-renders these values.
 */
export default function PerformanceControls({
  entry,
  onError,
  compact = false,
}: {
  entry: QueueEntryDTO;
  onError: (message: string) => void;
  compact?: boolean;
}) {
  const { versions, error: versionsError } = useSongVersions(entry.song.id);
  const [busy, setBusy] = useState<string | null>(null);
  const version = entry.songVersion;
  const keyCapable = !!version?.keyShiftCapable;
  const hasGuide = !!version?.hasGuideVocal;

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const adjust = (kind: "key" | "tempo", direction: AdjustDirection) =>
    run(`${kind}-${direction}`, () => (kind === "key" ? queueActions.keyShift(entry.id, direction) : queueActions.tempo(entry.id, direction)));

  const keyLabel = entry.keyShiftSemitones > 0 ? `+${entry.keyShiftSemitones}` : String(entry.keyShiftSemitones);

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? "gap-2" : "gap-3"}`}>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">Version</label>
        {versionsError ? (
          <p className="text-xs text-rose-300">{versionsError}</p>
        ) : !versions ? (
          <div className="h-9 animate-pulse rounded-xl bg-white/[0.06]" />
        ) : versions.length === 0 ? (
          <p className="text-xs text-white/40">Only the library video is available for this song.</p>
        ) : (
          <select
            value={version?.id ?? ""}
            disabled={busy !== null}
            onChange={(e) => e.target.value && run("version", () => queueActions.selectVersion(entry.id, e.target.value))}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition-colors focus:border-(--color-gold-500)/50"
          >
            {!version && <option value="">Choose a version…</option>}
            {versions.map((v) => (
              <option key={v.id} value={v.id} className="bg-(--color-ink-900)">
                {versionSummary(v)}
                {v.isDefault ? " (default)" : ""}
                {v.keyShiftCapable ? " · key-shift" : ""}
                {v.hasGuideVocal ? " · guide vocal" : ""}
                {v.hasLyrics ? " · lyrics" : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      <Stepper
        label="Key"
        value={keyLabel}
        unit="st"
        disabledReason={keyCapable ? null : "This version can't key-shift - choose an audio version"}
        busy={busy}
        canDown={entry.keyShiftSemitones > KEY_SHIFT_MIN_SEMITONES}
        canUp={entry.keyShiftSemitones < KEY_SHIFT_MAX_SEMITONES}
        isDefault={entry.keyShiftSemitones === 0}
        requested={entry.requestedKeyOffsetSemitones !== 0 ? `asked ${entry.requestedKeyOffsetSemitones > 0 ? "+" : ""}${entry.requestedKeyOffsetSemitones}` : null}
        onAdjust={(d) => adjust("key", d)}
      />
      <Stepper
        label="Tempo"
        value={String(entry.tempoPercent)}
        unit="%"
        disabledReason={null}
        busy={busy}
        canDown={entry.tempoPercent > TEMPO_MIN_PERCENT}
        canUp={entry.tempoPercent < TEMPO_MAX_PERCENT}
        isDefault={entry.tempoPercent === TEMPO_DEFAULT_PERCENT}
        requested={entry.requestedTempoPercent !== TEMPO_DEFAULT_PERCENT ? `asked ${entry.requestedTempoPercent}%` : null}
        onAdjust={(d) => adjust("tempo", d)}
      />

      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 sm:col-span-2">
        <div>
          <div className="text-sm text-white/80">Guide vocal</div>
          <div className="text-[11px] text-white/35">{hasGuide ? "Plays the lead-vocal stem quietly under the track" : "No guide-vocal stem on this version"}</div>
        </div>
        <Toggle
          checked={entry.guideVocalEnabled}
          disabled={!hasGuide || busy !== null}
          onChange={(next) => run("guide", () => queueActions.guideVocal(entry.id, next))}
          label="Guide vocal"
        />
      </div>
    </div>
  );
}

function Stepper({
  label,
  value,
  unit,
  disabledReason,
  busy,
  canDown,
  canUp,
  isDefault,
  requested,
  onAdjust,
}: {
  label: string;
  value: string;
  unit: string;
  disabledReason: string | null;
  busy: string | null;
  canDown: boolean;
  canUp: boolean;
  isDefault: boolean;
  requested: string | null;
  onAdjust: (d: AdjustDirection) => void;
}) {
  const disabled = disabledReason !== null || busy !== null;
  const btn =
    "h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-all duration-150 hover:bg-white/10 active:scale-95 disabled:opacity-30 outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60";
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2" title={disabledReason ?? undefined}>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">{label}</span>
        {requested && <span className="text-[10px] text-(--color-gold-400)/80">{requested}</span>}
      </div>
      <div className="flex items-center gap-2">
        <button className={btn} disabled={disabled || !canDown} onClick={() => onAdjust("DOWN")} aria-label={`${label} down`}>
          −
        </button>
        <div className={`flex-1 text-center text-lg tabular-nums ${isDefault ? "text-white/70" : "text-(--color-gold-400)"}`}>
          {value}
          <span className="ml-0.5 text-xs text-white/35">{unit}</span>
        </div>
        <button className={btn} disabled={disabled || !canUp} onClick={() => onAdjust("UP")} aria-label={`${label} up`}>
          +
        </button>
        <button
          className="rounded-lg px-1.5 py-1 text-[11px] text-white/40 transition-colors hover:text-white disabled:opacity-30"
          disabled={disabled || isDefault}
          onClick={() => onAdjust("RESET")}
          aria-label={`Reset ${label}`}
        >
          Reset
        </button>
      </div>
      {disabledReason && <p className="mt-1 text-[10px] leading-tight text-white/30">{disabledReason}</p>}
    </div>
  );
}

export function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 disabled:opacity-30 ${
        checked ? "bg-(--color-gold-500)" : "bg-white/15"
      }`}
    >
      <span
        className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-5" : "translate-x-0.5"}`}
      />
    </button>
  );
}
