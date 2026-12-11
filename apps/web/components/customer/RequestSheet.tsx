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
import { ExplicitBadge, Pill } from "./ui";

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
  const field = `w-full rounded-xl border border-white/10 bg-white/5 text-white placeholder:text-white/30 outline-none focus:border-(--color-gold-500)/60 ${
    kiosk ? "px-5 py-4 text-xl" : "px-4 py-3"
  }`;
  const label = `mb-1 block font-medium uppercase tracking-wide text-white/40 ${kiosk ? "text-sm" : "text-xs"}`;
  const duration = formatDuration(song.durationSeconds);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-sheet-title"
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-(--color-ink-900) ${
          kiosk ? "max-w-3xl p-8 pb-10" : "max-w-md p-5 pb-8"
        }`}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15" />
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="request-sheet-title" className={`font-semibold text-white ${kiosk ? "text-3xl" : "text-lg"}`}>
              {song.title}
              {song.isExplicit && <ExplicitBadge />}
            </h2>
            <p className={`text-white/40 ${kiosk ? "text-xl" : "text-sm"}`}>
              {song.artist}
              {duration ? ` · ${duration}` : ""}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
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
              className={`shrink-0 rounded-full border px-3 py-2 text-lg leading-none ${
                favorite.isFavorite ? "border-(--color-gold-500)/50 text-(--color-gold-400)" : "border-white/15 text-white/50"
              }`}
            >
              {favorite.isFavorite ? "♥" : "♡"}
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className={`shrink-0 rounded-full border border-white/15 leading-none text-white/60 ${kiosk ? "px-5 py-4 text-xl" : "px-3 py-2"}`}
          >
            ✕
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

        <span className={label} id="request-type-label">
          Who&apos;s singing
        </span>
        <div role="radiogroup" aria-labelledby="request-type-label" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1">
          {(["SOLO", "DUET", "GROUP"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={requestType === t}
              onClick={() => changeType(t)}
              className={`rounded-lg font-medium ${kiosk ? "py-4 text-lg" : "py-2 text-sm"} ${
                requestType === t ? "bg-white/15 text-white" : "text-white/50"
              }`}
            >
              {t === "SOLO" ? "Solo" : t === "DUET" ? "Duet" : "Group"}
            </button>
          ))}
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
                    className="shrink-0 rounded-xl border border-white/10 px-3 text-white/50"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {requestType === "GROUP" && participants.length < MAX_PARTICIPANT_NAMES && (
              <button
                type="button"
                onClick={() => setParticipants((prev) => [...prev, ""])}
                className={`text-(--color-gold-400) ${kiosk ? "text-lg" : "text-sm"}`}
              >
                + Add another singer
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
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 ${kiosk ? "py-4 text-lg" : "py-2.5 text-sm"} ${
                    versionId === v.id ? "border-(--color-gold-500)/50 bg-(--color-gold-500)/10" : "border-white/10 bg-white/5"
                  }`}
                >
                  <input
                    type="radio"
                    name="version"
                    checked={versionId === v.id}
                    onChange={() => setVersionId(v.id)}
                    className="accent-(--color-gold-500)"
                  />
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
          <button type="button" onClick={() => setShowNote(true)} className={`mb-4 text-white/50 underline underline-offset-2 ${kiosk ? "text-lg" : "text-sm"}`}>
            Add a note for the host
          </button>
        )}

        {error && (
          <p role="alert" className={`mb-3 text-rose-400 ${kiosk ? "text-lg" : "text-sm"}`}>
            {error}
          </p>
        )}

        <button
          onClick={submit}
          disabled={submitting || versions === null}
          className={`w-full rounded-xl bg-(--color-gold-500) text-center font-semibold text-black disabled:opacity-50 ${
            kiosk ? "py-6 text-2xl" : `py-4 ${text}`
          }`}
        >
          {submitting ? "Sending…" : "Submit Request"}
        </button>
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
  const btn = `rounded-lg bg-white/10 font-semibold text-white disabled:opacity-30 ${kiosk ? "h-14 w-14 text-2xl" : "h-10 w-10 text-lg"}`;
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-2">
      <div className={`mb-1 text-center uppercase tracking-wide text-white/40 ${kiosk ? "text-sm" : "text-[11px]"}`}>{label}</div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onDown} disabled={downDisabled} aria-label={`${label} down`} className={btn}>
          −
        </button>
        <span className={`text-white ${kiosk ? "text-xl" : "text-sm"}`} aria-live="polite">
          {value}
        </span>
        <button type="button" onClick={onUp} disabled={upDisabled} aria-label={`${label} up`} className={btn}>
          +
        </button>
      </div>
    </div>
  );
}
