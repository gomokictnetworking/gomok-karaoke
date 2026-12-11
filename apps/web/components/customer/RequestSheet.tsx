"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CreateRequestPayload, CreateRequestResponse, RequestType, SongDTO, SongVersionDTO } from "@gomok/shared";
import {
  KEY_SHIFT_MAX_SEMITONES,
  KEY_SHIFT_MIN_SEMITONES,
  MAX_PARTICIPANT_NAMES,
  PARTICIPANT_NAME_MAX_LENGTH,
  PRIVATE_NOTE_MAX_LENGTH,
  TEMPO_DEFAULT_PERCENT,
  TEMPO_MAX_PERCENT,
  TEMPO_MIN_PERCENT,
  TEMPO_STEP_PERCENT,
  isFreeTextContentSafe,
} from "@gomok/shared";
import { api } from "@/lib/api";
import { errorMessage, formatDuration } from "@/lib/customerApi";
import { ExplicitBadge, FieldError, Pill, Segmented, focusRing } from "./ui";
import { IconClose, IconHeart, IconMinus, IconPlus } from "./icons";

type Size = "phone" | "kiosk";

function newClientRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Bottom sheet for one song: singer name, solo/duet/group, the song version
 * (when the venue lets customers choose), key and tempo (only for versions
 * that can be key-shifted), and an optional private note for the host.
 * The server re-validates and clamps all of it.
 */
export default function RequestSheet({
  song,
  size = "phone",
  tableCode,
  stationName,
  initialSingerName = "",
  favorite,
  onClose,
  onSubmitted,
}: {
  song: SongDTO;
  size?: Size;
  tableCode?: string | null;
  stationName?: string | null;
  initialSingerName?: string;
  /** Present only for a signed-in customer. */
  favorite?: { isFavorite: boolean; toggle: () => Promise<void> };
  onClose: () => void;
  onSubmitted: (res: CreateRequestResponse, singerName: string) => void;
}) {
  const kiosk = size === "kiosk";
  const [singerName, setSingerName] = useState(initialSingerName);
  const [requestType, setRequestType] = useState<RequestType>("SOLO");
  const [participants, setParticipants] = useState<string[]>([""]);
  const [versions, setVersions] = useState<SongVersionDTO[] | null>(null);
  const [versionChoice, setVersionChoice] = useState(false);
  const [versionId, setVersionId] = useState<string | null>(null);
  const [keyOffset, setKeyOffset] = useState(0);
  const [tempo, setTempo] = useState(TEMPO_DEFAULT_PERCENT);
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [favBusy, setFavBusy] = useState(false);
  // Reused across retries of this sheet so a resubmission after a dropped
  // connection can't create a second request (server-side idempotency key).
  const clientRequestId = useRef(newClientRequestId());

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get<{ versions: SongVersionDTO[] }>(`/api/public/songs/${song.id}/versions`).catch(() => ({ versions: [] })),
      api
        .get<{ customerVersionChoiceEnabled: boolean }>("/api/public/request-settings")
        .catch(() => ({ customerVersionChoiceEnabled: false })),
    ]).then(([v, s]) => {
      if (cancelled) return;
      const sorted = [...v.versions].sort((a, b) => a.sortOrder - b.sortOrder);
      setVersions(sorted);
      setVersionChoice(s.customerVersionChoiceEnabled);
      setVersionId((sorted.find((x) => x.isDefault) ?? sorted[0])?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [song.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const defaultVersion = versions?.find((v) => v.isDefault) ?? null;
  const effectiveVersion = useMemo(() => {
    if (!versions) return null;
    if (versionChoice && versionId) return versions.find((v) => v.id === versionId) ?? null;
    return defaultVersion;
  }, [versions, versionChoice, versionId, defaultVersion]);
  const canShiftKey = Boolean(effectiveVersion?.keyShiftCapable);
  const showVersionPicker = versionChoice && (versions?.length ?? 0) > 1;

  useEffect(() => {
    if (!canShiftKey) {
      setKeyOffset(0);
      setTempo(TEMPO_DEFAULT_PERCENT);
    }
  }, [canShiftKey]);

  function changeType(t: RequestType) {
    setRequestType(t);
    setParticipants((prev) => (t === "DUET" ? [prev[0] ?? ""] : prev.length ? prev : [""]));
  }

  async function submit() {
    const name = singerName.trim();
    if (!name) {
      setError("Please enter the singer's name.");
      return;
    }
    const extraNames = requestType === "SOLO" ? [] : participants.map((p) => p.trim()).filter(Boolean);
    if (requestType !== "SOLO" && extraNames.length === 0) {
      setError(requestType === "DUET" ? "Add your duet partner's name." : "Add at least one more singer.");
      return;
    }
    if (![name, ...extraNames].every(isFreeTextContentSafe)) {
      setError("A name contains content that isn't allowed. Please rephrase it.");
      return;
    }
    if (note.trim() && !isFreeTextContentSafe(note)) {
      setError("Notes can't include links, phone numbers or profanity. Please rephrase it.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const payload: CreateRequestPayload = {
      songId: song.id,
      singerName: name,
      tableCode: tableCode ?? undefined,
      clientRequestId: clientRequestId.current,
    };
    if (requestType !== "SOLO") {
      payload.requestType = requestType;
      payload.participantNames = extraNames;
    }
    if (showVersionPicker && versionId) payload.versionId = versionId;
    if (canShiftKey) {
      if (keyOffset !== 0) payload.keyOffsetSemitones = keyOffset;
      if (tempo !== TEMPO_DEFAULT_PERCENT) payload.tempoPercent = tempo;
    }
    if (note.trim()) payload.privateNote = note.trim();
    if (stationName) payload.stationName = stationName;
    try {
      const res = await api.post<CreateRequestResponse>("/api/requests", payload);
      onSubmitted(res, name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const text = kiosk ? "text-lg" : "text-base";
  const field = `w-full rounded-2xl border border-white/10 bg-white/[0.04] text-white placeholder:text-white/25 transition-colors duration-150 hover:border-white/20 focus:border-(--color-gold-500)/60 ${focusRing} ${
    kiosk ? "px-5 py-4 text-xl" : "px-4 py-3"
  }`;
  const label = `mb-1.5 block font-medium uppercase text-white/40 ${kiosk ? "text-sm tracking-[0.14em]" : "text-[11px] tracking-[0.14em]"}`;
  const duration = formatDuration(song.durationSeconds);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-[28px] border border-b-0 border-white/10 bg-(--color-ink-900) shadow-[0_-24px_60px_-20px_rgba(0,0,0,0.9)] ${
          kiosk ? "max-w-3xl" : "max-w-md"
        }`}
      >
        <div className={`min-h-0 flex-1 overflow-y-auto ${kiosk ? "px-8 pt-4" : "px-5 pt-3"}`}>
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15" />
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="request-sheet-title" className={`font-semibold tracking-tight text-white ${kiosk ? "text-3xl" : "text-xl"}`}>
              {song.title}
              {song.isExplicit && <ExplicitBadge />}
            </h2>
            <p className={`text-white/40 ${kiosk ? "text-xl" : "text-sm"}`}>
              {song.artist}
              {duration ? ` · ${duration}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
              {song.source === "ONLINE_APPROVED" && <Pill>Online video</Pill>}
              {song.isExplicit && <Pill>Explicit lyrics</Pill>}
            </div>
          </div>
          {favorite && (
            <button
              onClick={async () => {
                setFavBusy(true);
                try {
                  await favorite.toggle();
                } finally {
                  setFavBusy(false);
                }
              }}
              disabled={favBusy}
              aria-pressed={favorite.isFavorite}
              aria-label={favorite.isFavorite ? "Remove from favorites" : "Save to favorites"}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition duration-150 active:scale-95 ${focusRing} ${
                favorite.isFavorite
                  ? "border-(--color-gold-500)/40 bg-(--color-gold-500)/10 text-(--color-gold-400)"
                  : "border-white/10 bg-white/[0.04] text-white/50 hover:text-white"
              }`}
            >
              <IconHeart filled={favorite.isFavorite} className="h-5 w-5" />
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className={`flex shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/60 transition duration-150 hover:text-white active:scale-95 ${focusRing} ${
              kiosk ? "h-16 w-16" : "h-11 w-11"
            }`}
          >
            <IconClose className={kiosk ? "h-7 w-7" : "h-5 w-5"} />
          </button>
        </div>

        <label htmlFor="singer-name" className={label}>
          Singer name
        </label>
        <input
          id="singer-name"
          autoFocus={!kiosk}
          value={singerName}
          onChange={(e) => setSingerName(e.target.value)}
          placeholder="Who's singing?"
          maxLength={60}
          className={`${field} mb-4`}
        />

        <span className={label}>Who&apos;s singing</span>
        <div className="mb-3">
          <Segmented
            label="Who's singing"
            size={kiosk ? "lg" : "md"}
            value={requestType}
            onChange={changeType}
            options={[
              { value: "SOLO", label: "Solo" },
              { value: "DUET", label: "Duet" },
              { value: "GROUP", label: "Group" },
            ]}
          />
        </div>
        {requestType !== "SOLO" && (
          <div className="mb-4 space-y-2">
            {participants.map((p, i) => (
              <div key={i} className="flex gap-2">
                <input
                  aria-label={requestType === "DUET" ? "Duet partner's name" : `Singer ${i + 2} name`}
                  value={p}
                  onChange={(e) => setParticipants((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={requestType === "DUET" ? "Duet partner's name" : `Singer ${i + 2}`}
                  maxLength={PARTICIPANT_NAME_MAX_LENGTH}
                  className={field}
                />
                {requestType === "GROUP" && participants.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove singer ${i + 2}`}
                    onClick={() => setParticipants((prev) => prev.filter((_, j) => j !== i))}
                    className={`flex w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 text-white/50 transition-colors duration-150 hover:text-white ${focusRing}`}
                  >
                    <IconClose className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {requestType === "GROUP" && participants.length < MAX_PARTICIPANT_NAMES && (
              <button
                type="button"
                onClick={() => setParticipants((prev) => [...prev, ""])}
                className={`inline-flex items-center gap-1.5 rounded-lg text-(--color-gold-400) transition-opacity duration-150 hover:opacity-80 ${focusRing} ${kiosk ? "text-lg" : "text-sm"}`}
              >
                <IconPlus className="h-4 w-4" /> Add another singer
              </button>
            )}
          </div>
        )}

        {showVersionPicker && versions && (
          <fieldset className="mb-4">
            <legend className={label}>Version</legend>
            <div className="space-y-1.5">
              {versions.map((v) => (
                <label
                  key={v.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-(--color-gold-500)/60 ${kiosk ? "py-4 text-lg" : "py-3 text-sm"} ${
                    versionId === v.id ? "border-(--color-gold-500)/50 bg-(--color-gold-500)/10" : "border-white/10 bg-white/5"
                  }`}
                >
                  <input
                    type="radio"
                    name="version"
                    checked={versionId === v.id}
                    onChange={() => setVersionId(v.id)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      versionId === v.id ? "border-(--color-gold-500) bg-(--color-gold-500)" : "border-white/25"
                    }`}
                  >
                    {versionId === v.id && <span className="h-2 w-2 rounded-full bg-black" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-white">{v.label}</span>
                  {v.hasGuideVocal && <Pill>Guide vocal</Pill>}
                  {v.isDefault && <Pill tone="gold">Default</Pill>}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {canShiftKey && (
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Stepper
              label="Key"
              value={keyOffset === 0 ? "Original" : `${keyOffset > 0 ? "+" : ""}${keyOffset}`}
              onDown={() => setKeyOffset((k) => Math.max(KEY_SHIFT_MIN_SEMITONES, k - 1))}
              onUp={() => setKeyOffset((k) => Math.min(KEY_SHIFT_MAX_SEMITONES, k + 1))}
              downDisabled={keyOffset <= KEY_SHIFT_MIN_SEMITONES}
              upDisabled={keyOffset >= KEY_SHIFT_MAX_SEMITONES}
              kiosk={kiosk}
            />
            <Stepper
              label="Tempo"
              value={`${tempo}%`}
              onDown={() => setTempo((t) => Math.max(TEMPO_MIN_PERCENT, t - TEMPO_STEP_PERCENT))}
              onUp={() => setTempo((t) => Math.min(TEMPO_MAX_PERCENT, t + TEMPO_STEP_PERCENT))}
              downDisabled={tempo <= TEMPO_MIN_PERCENT}
              upDisabled={tempo >= TEMPO_MAX_PERCENT}
              kiosk={kiosk}
            />
          </div>
        )}

        {showNote ? (
          <div className="mb-4">
            <label htmlFor="private-note" className={label}>
              Note for the host (private)
            </label>
            <textarea
              id="private-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={PRIVATE_NOTE_MAX_LENGTH}
              rows={2}
              placeholder="e.g. It's my friend's birthday!"
              className={`${field} resize-none`}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className={`mb-4 inline-flex items-center gap-1.5 rounded-lg text-white/50 transition-colors duration-150 hover:text-white ${focusRing} ${kiosk ? "text-lg" : "text-sm"}`}
          >
            <IconPlus className="h-4 w-4" /> Add a note for the host
          </button>
        )}

        </div>
        <div
          className={`border-t border-white/[0.06] bg-(--color-ink-900)/95 backdrop-blur ${
            kiosk ? "px-8 pb-8 pt-4" : "px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3"
          }`}
        >
          {error && (
            <div className={`mb-3 ${kiosk ? "text-lg" : ""}`}>
              <FieldError>{error}</FieldError>
            </div>
          )}
          <button
            onClick={submit}
            disabled={submitting || versions === null}
            className={`w-full rounded-2xl bg-(--color-gold-500) text-center font-semibold text-black shadow-[0_10px_30px_-12px_rgba(230,184,0,0.7)] transition duration-150 hover:bg-(--color-gold-400) active:scale-[0.98] disabled:opacity-40 ${focusRing} ${
              kiosk ? "py-6 text-2xl" : `py-4 ${text}`
            }`}
          >
            {submitting ? "Sending…" : versions === null ? "Loading options…" : "Submit request"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Stepper({
  label,
  value,
  onDown,
  onUp,
  downDisabled,
  upDisabled,
  kiosk,
}: {
  label: string;
  value: string;
  onDown: () => void;
  onUp: () => void;
  downDisabled: boolean;
  upDisabled: boolean;
  kiosk: boolean;
}) {
  const btn = `flex items-center justify-center rounded-xl bg-white/[0.08] text-white transition duration-150 hover:bg-white/[0.14] active:scale-95 disabled:opacity-25 ${focusRing} ${kiosk ? "h-14 w-14" : "h-11 w-11"}`;
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-2">
      <div className={`mb-1.5 text-center uppercase tracking-[0.14em] text-white/40 ${kiosk ? "text-sm" : "text-[10px]"}`}>{label}</div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onDown} disabled={downDisabled} aria-label={`${label} down`} className={btn}>
          <IconMinus className="h-4 w-4" />
        </button>
        <span className={`text-white ${kiosk ? "text-xl" : "text-sm"}`} aria-live="polite">
          {value}
        </span>
        <button type="button" onClick={onUp} disabled={upDisabled} aria-label={`${label} up`} className={btn}>
          <IconPlus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
