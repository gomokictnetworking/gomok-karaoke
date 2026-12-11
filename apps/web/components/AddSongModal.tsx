"use client";

import { useEffect, useState } from "react";
import type { SongDTO, TableDTO, YouTubeVideoResultDTO } from "@gomok/shared";
import { api } from "@/lib/api";
import { queueActions, songLookup } from "@/lib/queueActions";
import { useSongVersions, versionSummary } from "./operator/PerformanceControls";
import { EmptyState, InlineError, Skeleton, errorMessage, formatClock, inputClass } from "./operator/ui";

type Tab = "library" | "youtube";

export default function AddSongModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("library");
  const [selected, setSelected] = useState<SongDTO | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add song to queue"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl border border-white/10 bg-(--color-ink-900) p-5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.9)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight text-white">{selected ? "Who's singing?" : "Add a song"}</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-white/40 transition-colors hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>

        {selected ? (
          <SingerForm song={selected} onBack={() => setSelected(null)} onDone={onClose} />
        ) : (
          <>
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
              {(["library", "youtube"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`rounded-lg py-1.5 text-sm font-medium transition-colors duration-150 ${tab === t ? "bg-white/10 text-white" : "text-white/45 hover:text-white/80"}`}
                >
                  {t === "library" ? "Venue library" : "Search YouTube"}
                </button>
              ))}
            </div>
            {tab === "library" ? <LibrarySearch onPick={setSelected} /> : <YouTubeSearch onPick={setSelected} />}
          </>
        )}
      </div>
    </div>
  );
}

function LibrarySearch({ onPick }: { onPick: (s: SongDTO) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongDTO[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = setTimeout(() => {
      api
        .get<{ songs: SongDTO[] }>(`/api/songs?q=${encodeURIComponent(query)}`)
        .then((r) => {
          setResults(r.songs);
          setError(null);
        })
        .catch((err) => setError(errorMessage(err, "Search failed")));
    }, 200);
    return () => clearTimeout(handle);
  }, [query]);

  return (
    <>
      <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or artist…" className={`${inputClass} mb-3`} />
      <div className="min-h-[200px] flex-1 overflow-y-auto">
        {error ? (
          <InlineError message={error} />
        ) : results === null ? (
          <div className="space-y-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : results.length === 0 ? (
          <EmptyState icon="⌕" title={`Nothing in the library matches “${query}”`} hint="Try the YouTube tab to find it online." />
        ) : (
          <ul className="space-y-1">
            {results.map((song) => (
              <li key={song.id}>
                <button
                  onClick={() => onPick(song)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-white">{song.title}</span>
                    <span className="block truncate text-xs text-white/40">
                      {song.artist}
                      {song.genre ? ` · ${song.genre}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[11px] text-white/35">
                    {song.source === "ONLINE_APPROVED" && <span>YouTube</span>}
                    {song.hasLyrics && <span>Lyrics</span>}
                    {song.durationSeconds ? <span className="tabular-nums">{formatClock(song.durationSeconds)}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function YouTubeSearch({ onPick }: { onPick: (s: SongDTO) => void }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<{ enabled: boolean; results: YouTubeVideoResultDTO[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    try {
      setState(await songLookup.youtubeSearch(query.trim()));
    } catch (err) {
      setError(errorMessage(err, "YouTube search failed"));
    } finally {
      setSearching(false);
    }
  }

  async function pick(video: YouTubeVideoResultDTO) {
    setPicking(video.videoId);
    setError(null);
    try {
      onPick(await songLookup.youtubePick(video.videoId));
    } catch (err) {
      setError(errorMessage(err, "Could not add that video"));
    } finally {
      setPicking(null);
    }
  }

  return (
    <>
      <form onSubmit={search} className="mb-3 flex gap-2">
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Song title + “karaoke”…" className={inputClass} />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="rounded-xl bg-(--color-gold-500) px-4 text-sm font-semibold text-black transition hover:bg-(--color-gold-400) disabled:opacity-40"
        >
          {searching ? "…" : "Search"}
        </button>
      </form>
      {error && (
        <div className="mb-3">
          <InlineError message={error} />
        </div>
      )}
      <div className="min-h-[200px] flex-1 overflow-y-auto">
        {searching ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : !state ? (
          <EmptyState icon="▶" title="Find a karaoke track on YouTube" hint="Picked videos are verified by the server and streamed on the display, never downloaded." />
        ) : !state.enabled ? (
          <EmptyState icon="▶" title="YouTube discovery isn't set up for this venue" hint="A venue admin can enable it with a YouTube API key." />
        ) : state.results.length === 0 ? (
          <EmptyState icon="⌕" title="No embeddable results" />
        ) : (
          <ul className="space-y-1">
            {state.results.map((v) => (
              <li key={v.videoId}>
                <button
                  disabled={picking !== null}
                  onClick={() => pick(v)}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-white/[0.06] disabled:opacity-50"
                >
                  <Thumb src={v.thumbnailUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm text-white">{v.title}</span>
                    <span className="block truncate text-xs text-white/40">
                      {v.channelTitle}
                      {v.durationSeconds ? ` · ${formatClock(v.durationSeconds)}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-(--color-gold-400)">{picking === v.videoId ? "Adding…" : "Choose"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function Thumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-white/25">▶</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" onError={() => setFailed(true)} className="h-12 w-20 shrink-0 rounded-lg object-cover" />;
}

function SingerForm({ song, onBack, onDone }: { song: SongDTO; onBack: () => void; onDone: () => void }) {
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [singerName, setSingerName] = useState("");
  const [tableCode, setTableCode] = useState("");
  const [versionId, setVersionId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { versions } = useSongVersions(song.id);

  useEffect(() => {
    api
      .get<{ tables: TableDTO[] }>("/api/tables")
      .then((r) => setTables(r.tables.filter((t) => t.isActive)))
      .catch(() => undefined);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!singerName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const entry = await queueActions.manualAdd(song.id, singerName.trim(), tableCode || null);
      if (versionId && versionId !== entry.songVersion?.id) await queueActions.selectVersion(entry.id, versionId);
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Could not add song"));
    } finally {
      setSubmitting(false);
    }
  }

  const label = "mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/40";

  return (
    <form onSubmit={submit}>
      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
        <div className="min-w-0">
          <div className="truncate font-medium text-white">{song.title}</div>
          <div className="truncate text-sm text-white/40">{song.artist}</div>
        </div>
        <button type="button" onClick={onBack} className="shrink-0 text-xs text-(--color-gold-400) transition-colors hover:text-(--color-gold-500)">
          Change
        </button>
      </div>

      <label className={label} htmlFor="singer">
        Singer name
      </label>
      <input id="singer" autoFocus value={singerName} maxLength={60} onChange={(e) => setSingerName(e.target.value)} className={`${inputClass} mb-3`} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="table">
            Table
          </label>
          <select id="table" value={tableCode} onChange={(e) => setTableCode(e.target.value)} className={inputClass}>
            <option value="">No table</option>
            {tables.map((t) => (
              <option key={t.id} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="version">
            Version
          </label>
          <select id="version" value={versionId} onChange={(e) => setVersionId(e.target.value)} className={inputClass} disabled={!versions || versions.length === 0}>
            <option value="">{versions && versions.length === 0 ? "Library video" : "Default"}</option>
            {versions?.map((v) => (
              <option key={v.id} value={v.id}>
                {versionSummary(v)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="mb-3">
          <InlineError message={error} />
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !singerName.trim()}
        className="w-full rounded-xl bg-(--color-gold-500) py-3 text-center font-semibold text-black transition hover:bg-(--color-gold-400) active:scale-[0.99] disabled:opacity-40"
      >
        {submitting ? "Adding…" : "Add to queue"}
      </button>
    </form>
  );
}
