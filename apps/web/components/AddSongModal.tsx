"use client";

import { useEffect, useState } from "react";
import type { SongDTO, TableDTO } from "@gomok/shared";
import { api, ApiError } from "@/lib/api";
import { queueActions } from "@/lib/queueActions";

export default function AddSongModal({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongDTO[]>([]);
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [selected, setSelected] = useState<SongDTO | null>(null);
  const [singerName, setSingerName] = useState("");
  const [tableCode, setTableCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ tables: TableDTO[] }>("/api/tables")
      .then((r) => setTables(r.tables.filter((t) => t.isActive)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => {
      api
        .get<{ songs: SongDTO[] }>(`/api/songs?q=${encodeURIComponent(query)}`)
        .then((r) => setResults(r.songs))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(handle);
  }, [query]);

  async function submit() {
    if (!selected || !singerName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await queueActions.manualAdd(selected.id, singerName.trim(), tableCode || null);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add song");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-white/10 bg-(--color-ink-900) p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Add Song to Queue</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white">
            ✕
          </button>
        </div>

        {!selected ? (
          <>
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search library…"
              className="mb-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-(--color-gold-500)/60"
            />
            <ul className="flex-1 space-y-1 overflow-y-auto">
              {results.map((song) => (
                <li key={song.id}>
                  <button
                    onClick={() => setSelected(song)}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-white/5"
                  >
                    <span>
                      <span className="text-white">{song.title}</span>{" "}
                      <span className="text-sm text-white/40">- {song.artist}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div>
            <div className="mb-3 rounded-lg bg-white/5 px-3 py-2">
              <div className="text-white">{selected.title}</div>
              <div className="text-sm text-white/40">{selected.artist}</div>
              <button onClick={() => setSelected(null)} className="mt-1 text-xs text-(--color-gold-400) underline underline-offset-2">
                Change song
              </button>
            </div>

            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-white/40">Singer name</label>
            <input
              autoFocus
              value={singerName}
              onChange={(e) => setSingerName(e.target.value)}
              className="mb-3 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-(--color-gold-500)/60"
            />

            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-white/40">Table (optional)</label>
            <select
              value={tableCode}
              onChange={(e) => setTableCode(e.target.value)}
              className="mb-4 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-(--color-gold-500)/60"
            >
              <option value="">No table</option>
              {tables.map((t) => (
                <option key={t.id} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>

            {error && <p className="mb-3 text-sm text-rose-400">{error}</p>}

            <button
              onClick={submit}
              disabled={submitting || !singerName.trim()}
              className="w-full rounded-xl bg-(--color-gold-500) py-3 text-center font-semibold text-black disabled:opacity-50"
            >
              {submitting ? "Adding…" : "Add to Queue"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
