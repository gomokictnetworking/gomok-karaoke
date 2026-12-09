"use client";

import { useEffect, useState } from "react";
import type { SongDTO } from "@gomok/shared";
import { api, ApiError } from "@/lib/api";

type AdminSong = SongDTO & { isArchived: boolean };

export default function SongsTab({ canManage }: { canManage: boolean }) {
  const [songs, setSongs] = useState<AdminSong[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  function reload() {
    setLoading(true);
    api
      .get<{ songs: AdminSong[] }>(`/api/admin/songs?q=${encodeURIComponent(query)}`)
      .then((r) => setSongs(r.songs))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load songs"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const t = setTimeout(reload, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function toggleArchive(song: AdminSong) {
    try {
      await api.patch(`/api/admin/songs/${song.id}`, { isArchived: !song.isArchived });
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update song");
    }
  }

  async function remove(song: AdminSong) {
    try {
      await api.delete(`/api/admin/songs/${song.id}`);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete song");
    }
  }

  async function uploadVideo(song: AdminSong, file: File) {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", "VIDEO");
    try {
      await api.upload(`/api/admin/songs/${song.id}/media`, form);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search library…"
          className="w-full max-w-sm rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-white outline-none focus:border-(--color-gold-500)/60"
        />
        {canManage && (
          <button onClick={() => setShowAdd(true)} className="shrink-0 rounded-xl bg-(--color-gold-500) px-4 py-2.5 text-sm font-semibold text-black">
            + Add Song
          </button>
        )}
      </div>

      {error && <p className="mb-3 text-sm text-rose-400">{error}</p>}

      {showAdd && <AddSongForm onDone={() => (setShowAdd(false), reload())} onCancel={() => setShowAdd(false)} />}

      {loading ? (
        <p className="text-white/40">Loading…</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-white/40">
              <tr>
                <th className="px-3 py-2">Title</th>
                <th className="px-3 py-2">Artist</th>
                <th className="px-3 py-2">Genre</th>
                <th className="px-3 py-2 text-center">Video</th>
                <th className="px-3 py-2 text-center">Requests</th>
                <th className="px-3 py-2">Status</th>
                {canManage && <th className="px-3 py-2">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {songs.map((s) => (
                <tr key={s.id} className="border-t border-white/5">
                  <td className="px-3 py-2 text-white">{s.title}</td>
                  <td className="px-3 py-2 text-white/60">{s.artist}</td>
                  <td className="px-3 py-2 text-white/40">{s.genre ?? "-"}</td>
                  <td className="px-3 py-2 text-center">{s.hasVideo ? "✅" : "—"}</td>
                  <td className="px-3 py-2 text-center text-white/50">{s.requestCount}</td>
                  <td className="px-3 py-2">
                    {s.isArchived ? <span className="text-white/30">Archived</span> : <span className="text-emerald-400">Active</span>}
                  </td>
                  {canManage && (
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer text-xs text-(--color-gold-400) underline underline-offset-2">
                          Upload video
                          <input
                            type="file"
                            accept="video/*"
                            className="hidden"
                            onChange={(e) => e.target.files?.[0] && uploadVideo(s, e.target.files[0])}
                          />
                        </label>
                        <button onClick={() => toggleArchive(s)} className="text-xs text-white/50 underline underline-offset-2">
                          {s.isArchived ? "Unarchive" : "Archive"}
                        </button>
                        <button onClick={() => remove(s)} className="text-xs text-rose-400 underline underline-offset-2">
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {songs.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-white/30">
                    No songs found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AddSongForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!title.trim() || !artist.trim()) {
      setError("Title and artist are required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.post("/api/admin/songs", { title: title.trim(), artist: artist.trim(), genre: genre || null, language: language || null });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add song");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/5 p-4 sm:grid-cols-4">
      <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
      <input placeholder="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
      <input placeholder="Genre (optional)" value={genre} onChange={(e) => setGenre(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
      <input placeholder="Language (optional)" value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
      {error && <p className="col-span-full text-sm text-rose-400">{error}</p>}
      <div className="col-span-full flex gap-2">
        <button onClick={submit} disabled={saving} className="rounded-lg bg-(--color-gold-500) px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
          {saving ? "Saving…" : "Save song"}
        </button>
        <button onClick={onCancel} className="rounded-lg border border-white/10 px-4 py-2 text-sm text-white/60">
          Cancel
        </button>
      </div>
      <p className="col-span-full text-xs text-white/30">
        After saving, upload the karaoke video file from the table below. Supported: any browser-playable video format (MP4/H.264
        recommended).
      </p>
    </div>
  );
}
