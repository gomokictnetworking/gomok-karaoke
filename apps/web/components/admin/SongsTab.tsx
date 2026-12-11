"use client";

import { useEffect, useState } from "react";
import type { AdminSongDTO, SongImportResultDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, errorMessage, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, DataTable, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Toggle, useSaver, useToast } from "./ui";
import SongDetail from "./SongDetail";

type Filter = "ALL" | "ACTIVE" | "ARCHIVED" | "FEATURED" | "EXPLICIT" | "NO_MEDIA" | "LICENSE_EXPIRING";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All songs" },
  { key: "ACTIVE", label: "Active" },
  { key: "ARCHIVED", label: "Archived" },
  { key: "FEATURED", label: "Venue Picks (featured)" },
  { key: "EXPLICIT", label: "Explicit" },
  { key: "NO_MEDIA", label: "Missing media" },
  { key: "LICENSE_EXPIRING", label: "License expiring ≤ 30 days / expired" },
];

function licenseExpiringSoon(s: AdminSongDTO): boolean {
  if (!s.licenseExpiresAt) return false;
  const days = (new Date(s.licenseExpiresAt).getTime() - Date.now()) / 86_400_000;
  return days <= 30;
}

export default function SongsTab({ canManage }: ScreenProps) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [openSongId, setOpenSongId] = useState<string | null>(null);
  const { run } = useSaver();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const songs = useLoad(() => api.get<{ songs: AdminSongDTO[] }>(`/api/admin/songs?q=${encodeURIComponent(debounced)}`).then((r) => r.songs), [debounced]);

  const list = (songs.data ?? []).filter((s) => {
    switch (filter) {
      case "ACTIVE":
        return !s.isArchived;
      case "ARCHIVED":
        return s.isArchived;
      case "FEATURED":
        return s.isFeatured;
      case "EXPLICIT":
        return s.isExplicit;
      case "NO_MEDIA":
        return !s.hasVideo && !s.hasInstrumental;
      case "LICENSE_EXPIRING":
        return licenseExpiringSoon(s);
      default:
        return true;
    }
  });

  async function quickToggle(song: AdminSongDTO, patch: Partial<Pick<AdminSongDTO, "isFeatured" | "isArchived" | "isExplicit">>, msg: string) {
    const ok = await run(() => api.patch(`/api/admin/songs/${song.id}`, patch), msg);
    if (ok) songs.setData((prev) => prev?.map((s) => (s.id === song.id ? { ...s, ...patch } : s)) ?? prev);
  }

  const openSong = songs.data?.find((s) => s.id === openSongId) ?? null;

  return (
    <div>
      <PageHeader
        title="Song library"
        description="Search and edit song metadata, licensing and content flags, upload media, manage versions and lyrics, run AI vocal separation and announce new additions to customers."
        actions={
          canManage && (
            <>
              <Button onClick={() => setShowImport(true)}>Import CSV</Button>
              <Button variant="primary" onClick={() => setShowAdd(true)}>
                + Add song
              </Button>
            </>
          )
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or artist…" className="max-w-sm" aria-label="Search songs" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="max-w-xs" aria-label="Filter songs">
          {FILTERS.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </Select>
        <span className="self-center text-xs text-white/35">
          {songs.data ? `${list.length} of ${songs.data.length} shown${songs.data.length === 200 ? " (search is capped at 200 results)" : ""}` : ""}
        </span>
      </div>

      {songs.error && <div className="mb-3"><ErrorState message={songs.error} onRetry={songs.reload} /></div>}
      {!songs.data && !songs.error ? (
        <Loading />
      ) : songs.data ? (
        <DataTable
          head={["Title", "Artist", "Genre / language", "Media", "Flags", "License", "Requests", "Status", ""]}
          empty={list.length === 0 && <Empty>{debounced || filter !== "ALL" ? "No songs match this search/filter." : "The library is empty. Add a song or import a CSV."}</Empty>}
        >
          {list.map((s) => (
            <tr key={s.id} className={`hover:bg-white/[0.03] ${s.isArchived ? "opacity-60" : ""}`}>
              <td>
                <button onClick={() => setOpenSongId(s.id)} className="text-left font-medium text-white hover:text-(--color-gold-400)">
                  {s.title}
                </button>
              </td>
              <td className="text-white/60">{s.artist}</td>
              <td className="text-white/40">
                {s.genre ?? "-"}
                {s.language ? ` · ${s.language}` : ""}
              </td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {s.hasVideo && <Badge tone="blue">Video</Badge>}
                  {s.hasInstrumental && <Badge tone="blue">Instrumental</Badge>}
                  {s.hasLyrics && <Badge tone="blue">Lyrics</Badge>}
                  {!s.hasVideo && !s.hasInstrumental && <Badge tone="amber">No media</Badge>}
                </div>
              </td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {s.isFeatured && <Badge tone="gold">Venue Pick</Badge>}
                  {s.isExplicit && <Badge tone="red">Explicit</Badge>}
                  {s.source !== "LOCAL_LIBRARY" && <Badge>{s.source === "AI_GENERATED" ? "AI" : "Online"}</Badge>}
                </div>
              </td>
              <td className="text-xs text-white/45">
                {s.licenseType ?? "-"}
                {s.licenseExpiresAt && (
                  <div className={licenseExpiringSoon(s) ? "text-amber-300" : ""}>exp. {s.licenseExpiresAt.slice(0, 10)}</div>
                )}
              </td>
              <td className="text-center text-white/50">{s.requestCount}</td>
              <td>{s.isArchived ? <span className="text-white/35">Archived</span> : <span className="text-emerald-400">Active</span>}</td>
              <td>
                <div className="flex flex-wrap justify-end gap-2">
                  {canManage && (
                    <>
                      <button className="text-xs text-white/50 underline underline-offset-2" onClick={() => quickToggle(s, { isFeatured: !s.isFeatured }, s.isFeatured ? "Removed from Venue Picks" : "Added to Venue Picks")}>
                        {s.isFeatured ? "Unfeature" : "Feature"}
                      </button>
                      <button className="text-xs text-white/50 underline underline-offset-2" onClick={() => quickToggle(s, { isArchived: !s.isArchived }, s.isArchived ? "Song restored" : "Song archived")}>
                        {s.isArchived ? "Unarchive" : "Archive"}
                      </button>
                    </>
                  )}
                  <button className="text-xs text-(--color-gold-400) underline underline-offset-2" onClick={() => setOpenSongId(s.id)}>
                    {canManage ? "Manage" : "View"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </DataTable>
      ) : null}

      {showAdd && (
        <AddSongModal
          onClose={() => setShowAdd(false)}
          onCreated={(id) => {
            setShowAdd(false);
            void songs.reload().then(() => setOpenSongId(id));
          }}
        />
      )}
      {showImport && <ImportCsvModal onClose={() => setShowImport(false)} onImported={() => songs.reload()} />}
      {openSong && (
        <SongDetail
          song={openSong}
          canManage={canManage}
          onClose={() => setOpenSongId(null)}
          onChanged={() => songs.reload()}
          onDeleted={() => {
            setOpenSongId(null);
            void songs.reload();
          }}
        />
      )}
    </div>
  );
}

function AddSongModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [form, setForm] = useState({ title: "", artist: "", genre: "", language: "", durationSeconds: "", licenseType: "", licensedFrom: "", licenseExpiresAt: "", isExplicit: false });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit() {
    if (!form.title.trim() || !form.artist.trim()) return setError("Title and artist are required");
    const duration = form.durationSeconds ? Number(form.durationSeconds) : null;
    if (duration !== null && (!Number.isInteger(duration) || duration <= 0)) return setError("Duration must be a whole number of seconds");
    setSaving(true);
    setError(null);
    try {
      const song = await api.post<{ id: string }>("/api/admin/songs", {
        title: form.title.trim(),
        artist: form.artist.trim(),
        genre: form.genre.trim() || null,
        language: form.language.trim() || null,
        durationSeconds: duration,
        licenseType: form.licenseType.trim() || null,
        licensedFrom: form.licensedFrom.trim() || null,
        licenseExpiresAt: form.licenseExpiresAt || null,
        isExplicit: form.isExplicit,
      });
      toast.success(`Added "${form.title.trim()}" - upload its media next`);
      onCreated(song.id);
    } catch (err) {
      setError(errorMessage(err, "Could not add song"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add song"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={saving} onClick={submit}>
            Save song
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Title *"><Input value={form.title} onChange={set("title")} autoFocus /></Field>
        <Field label="Artist *"><Input value={form.artist} onChange={set("artist")} /></Field>
        <Field label="Genre"><Input value={form.genre} onChange={set("genre")} /></Field>
        <Field label="Language"><Input value={form.language} onChange={set("language")} /></Field>
        <Field label="Duration (seconds)"><Input type="number" min={1} value={form.durationSeconds} onChange={set("durationSeconds")} /></Field>
        <Field label="License type"><Input value={form.licenseType} onChange={set("licenseType")} placeholder="e.g. Commercial karaoke license" /></Field>
        <Field label="Licensed from"><Input value={form.licensedFrom} onChange={set("licensedFrom")} /></Field>
        <Field label="License expires"><Input type="date" value={form.licenseExpiresAt} onChange={set("licenseExpiresAt")} /></Field>
        <div className="sm:col-span-2">
          <Toggle checked={form.isExplicit} onChange={(v) => setForm({ ...form, isExplicit: v })} label="Explicit content" description="Hidden from customers when the venue turns on 'Hide explicit content'." />
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
    </Modal>
  );
}

function ImportCsvModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<SongImportResultDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function submit() {
    if (!file) return setError("Choose a CSV file first");
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    try {
      const r = await api.upload<SongImportResultDTO>("/api/admin/songs/import", form);
      setResult(r);
      toast.success(`Imported ${r.imported} song${r.imported === 1 ? "" : "s"}`);
      onImported();
    } catch (err) {
      setError(errorMessage(err, "Import failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Import songs from CSV"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{result ? "Done" : "Cancel"}</Button>
          {!result && (
            <Button variant="primary" busy={busy} onClick={submit}>
              Import
            </Button>
          )}
        </>
      }
    >
      <p className="mb-3 text-sm text-white/55">
        Metadata only - upload media per song afterwards. The header row needs <code className="text-(--color-gold-400)">title</code> and{" "}
        <code className="text-(--color-gold-400)">artist</code>; optional <code>genre</code>, <code>language</code>, <code>durationSeconds</code>. Max 5,000 rows / 5 MB.
      </p>
      <pre className="mb-3 overflow-x-auto rounded-lg bg-black/30 p-3 text-xs text-white/50">title,artist,genre,language,durationSeconds{"\n"}Bohemian Rhapsody,Queen,Rock,English,354</pre>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="CSV file"
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setResult(null);
        }}
        className="block w-full text-sm text-white/60 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2 file:text-white"
      />
      {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
      {result && (
        <Card className="mt-4" title={`Imported ${result.imported} · skipped ${result.skippedCount}`}>
          {result.skipped.length > 0 ? (
            <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-white/55">
              {result.skipped.map((s) => (
                <li key={s.row}>
                  Row {s.row}: {s.reason}
                </li>
              ))}
              {result.skippedCount > result.skipped.length && <li>…and {result.skippedCount - result.skipped.length} more</li>}
            </ul>
          ) : (
            <p className="text-xs text-white/45">No rows were skipped.</p>
          )}
        </Card>
      )}
    </Modal>
  );
}
