"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LyricsDTO, LyricsFormat, LyricsPreviewDTO } from "@gomok/shared";
import { getLyricHighlightState, parseLrc } from "@gomok/shared";
import { api, apiPut, errorMessage, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, ConfirmButton, ErrorState, Field, Loading, Select, Textarea, useSaver, useToast } from "./ui";

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`;
}

export default function LyricsEditor({ versionId, canManage, onChanged }: { versionId: string; canManage: boolean; onChanged: () => void }) {
  const lyrics = useLoad(() => api.get<LyricsDTO | null>(`/api/admin/versions/${versionId}/lyrics`), [versionId]);
  const [format, setFormat] = useState<LyricsFormat>("LRC");
  const [content, setContent] = useState("");
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [serverPreview, setServerPreview] = useState<LyricsPreviewDTO | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const { busy, run } = useSaver();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  // Seed the editor once the stored lyrics arrive.
  useEffect(() => {
    if (lyrics.loading || loadedFor === versionId) return;
    if (lyrics.data) {
      setFormat(lyrics.data.format);
      setContent(lyrics.data.content);
    }
    if (!lyrics.error) setLoadedFor(versionId);
  }, [lyrics.data, lyrics.loading, lyrics.error, loadedFor, versionId]);

  // Server-side validation preview (same parser the display uses), debounced.
  useEffect(() => {
    if (!canManage || !content.trim()) {
      setServerPreview(null);
      return;
    }
    const t = setTimeout(() => {
      api
        .post<LyricsPreviewDTO>("/api/admin/lyrics/preview", { format, content })
        .then((p) => {
          setServerPreview(p);
          setPreviewError(null);
        })
        .catch((err) => setPreviewError(errorMessage(err, "Preview failed")));
    }, 400);
    return () => clearTimeout(t);
  }, [content, format, canManage]);

  const cues = useMemo(() => (format === "LRC" ? parseLrc(content) : []), [content, format]);
  const lastCue = cues.length ? cues[cues.length - 1].timeSeconds + 4 : 0;
  const highlight = getLyricHighlightState(cues, position, 2);

  useEffect(() => {
    if (!playing) return;
    const started = performance.now() - position * 1000;
    const t = setInterval(() => {
      const p = (performance.now() - started) / 1000;
      if (p >= lastCue) {
        setPlaying(false);
        setPosition(lastCue);
      } else setPosition(p);
    }, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, lastCue]);

  const dirty = lyrics.data ? lyrics.data.content !== content || lyrics.data.format !== format : content.trim().length > 0;

  async function save() {
    if (!content.trim()) return toast.error("Lyrics can't be empty - use Delete to remove them");
    const ok = await run(async () => {
      const saved = await apiPut<LyricsDTO>(`/api/admin/versions/${versionId}/lyrics`, { format, content, sourceFilename: lyrics.data?.sourceFilename ?? null });
      lyrics.setData(saved);
    }, "Lyrics saved");
    if (ok) onChanged();
  }

  async function upload(file: File) {
    const form = new FormData();
    form.append("file", file);
    const ok = await run(async () => {
      const saved = await api.upload<LyricsDTO>(`/api/admin/versions/${versionId}/lyrics/upload`, form);
      lyrics.setData(saved);
      setFormat(saved.format);
      setContent(saved.content);
    }, `Uploaded ${file.name}`);
    if (fileRef.current) fileRef.current.value = "";
    if (ok) onChanged();
  }

  async function remove() {
    const ok = await run(() => api.delete(`/api/admin/versions/${versionId}/lyrics`), "Lyrics deleted");
    if (ok) {
      lyrics.setData(null);
      setContent("");
      onChanged();
    }
  }

  if (lyrics.error && loadedFor !== versionId) return <ErrorState message={lyrics.error} onRetry={lyrics.reload} />;
  if (loadedFor !== versionId) return <Loading rows={3} />;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Format" className="w-52">
            <Select value={format} disabled={!canManage} onChange={(e) => setFormat(e.target.value as LyricsFormat)}>
              <option value="LRC">LRC (time-synced)</option>
              <option value="PLAIN">Plain text</option>
            </Select>
          </Field>
          {lyrics.data ? (
            <span className="pb-2 text-xs text-white/40">
              Saved {formatDateTime(lyrics.data.updatedAt)}
              {lyrics.data.sourceFilename ? ` · from ${lyrics.data.sourceFilename}` : ""}
            </span>
          ) : (
            <span className="pb-2 text-xs text-white/40">No lyrics stored for this version yet.</span>
          )}
        </div>
        <Textarea
          value={content}
          readOnly={!canManage}
          onChange={(e) => setContent(e.target.value)}
          rows={18}
          spellCheck={false}
          aria-label="Lyrics content"
          placeholder={format === "LRC" ? "[00:12.00]First line of the song\n[00:15.50]Second line…" : "Paste the lyrics here, one line per row."}
          className="font-mono text-xs leading-relaxed"
        />
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" busy={busy} disabled={!dirty} onClick={save}>
              Save lyrics
            </Button>
            <label className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white/80 transition-colors duration-150 hover:bg-white/[0.08]">
              Upload .lrc / .txt
              <input ref={fileRef} type="file" accept=".lrc,.txt,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
            {lyrics.data && (
              <ConfirmButton onConfirm={remove} title="Delete these lyrics?" message="The lyrics for this version are removed. Audio-only versions fall back to playing without on-screen lyrics." confirmLabel="Delete lyrics">
                Delete
              </ConfirmButton>
            )}
            {dirty && <span className="text-xs text-amber-300">Unsaved changes</span>}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="rounded-2xl border border-white/10 bg-black/40 p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-white/40 uppercase">Display preview</span>
            {format === "LRC" ? <Badge tone={cues.length ? "green" : "amber"}>{cues.length} cues</Badge> : <Badge>Plain text</Badge>}
          </div>
          {format === "LRC" ? (
            cues.length === 0 ? (
              <p className="py-10 text-center text-sm text-white/35">No [mm:ss.xx] timestamps found yet.</p>
            ) : (
              <>
                <div className="flex min-h-36 flex-col items-center justify-center gap-2 text-center">
                  <p className="text-xl font-semibold text-(--color-gold-400)">{highlight.currentLine ?? "♪"}</p>
                  {highlight.upcomingLines.map((l, i) => (
                    <p key={i} className="text-sm text-white/45">
                      {l}
                    </p>
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <Button size="sm" onClick={() => (position >= lastCue ? (setPosition(0), setPlaying(true)) : setPlaying(!playing))}>
                    {playing ? "Pause" : "Play"}
                  </Button>
                  <input
                    type="range"
                    min={0}
                    max={lastCue}
                    step={0.1}
                    value={position}
                    onChange={(e) => {
                      setPlaying(false);
                      setPosition(Number(e.target.value));
                    }}
                    className="flex-1 accent-(--color-gold-500)"
                    aria-label="Preview position"
                  />
                  <span className="w-16 text-right font-mono text-xs text-white/50 tabular-nums">{fmtTime(position)}</span>
                </div>
              </>
            )
          ) : (
            <div className="max-h-56 overflow-y-auto text-center text-sm leading-relaxed whitespace-pre-line text-white/70">{content.trim() || "Nothing to preview yet."}</div>
          )}
        </div>

        {format === "LRC" && cues.length > 0 && (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-white/10">
            {cues.map((c, i) => (
              <button
                key={i}
                onClick={() => {
                  setPlaying(false);
                  setPosition(c.timeSeconds);
                }}
                className={`flex w-full gap-3 px-3 py-1.5 text-left text-xs transition-colors duration-150 hover:bg-white/5 ${i === highlight.currentIndex ? "bg-(--color-gold-500)/10 text-(--color-gold-400)" : "text-white/60"}`}
              >
                <span className="font-mono text-white/35 tabular-nums">{fmtTime(c.timeSeconds)}</span>
                <span className="truncate">{c.text || "(instrumental)"}</span>
              </button>
            ))}
          </div>
        )}

        {canManage && (serverPreview || previewError) && (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs">
            <div className="mb-1 font-medium text-white/60">Server validation</div>
            {previewError ? (
              <p className="text-rose-300">{previewError}</p>
            ) : serverPreview ? (
              <>
                <p className="text-white/50">
                  {serverPreview.cueCount} timed cue{serverPreview.cueCount === 1 ? "" : "s"} · first lines: {serverPreview.sampleLines.join(" / ") || "-"}
                </p>
                {serverPreview.warning && <p className="mt-1 text-amber-300">{serverPreview.warning}</p>}
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
