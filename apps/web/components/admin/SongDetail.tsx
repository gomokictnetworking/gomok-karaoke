"use client";

import { useEffect, useRef, useState } from "react";
import type { AdminSongDTO, AiJobDTO, CustomerSegmentKey, SongVersionDTO, SongVersionKind } from "@gomok/shared";
import { api, errorMessage, formatDateTime, humanize, useLoad } from "@/lib/adminApi";
import { CUSTOMER_SEGMENTS } from "@/lib/adminSegments";
import { Badge, Button, Card, ConfirmButton, Empty, ErrorState, Field, Input, LinkButton, Loading, Modal, Notice, Select, Tabs, Toggle, useSaver, useToast } from "./ui";
import LyricsEditor from "./LyricsEditor";

type DetailTab = "details" | "versions" | "lyrics" | "ai" | "announce";

export default function SongDetail({ song, canManage, onClose, onChanged, onDeleted }: {
  song: AdminSongDTO;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [tab, setTab] = useState<DetailTab>("details");
  const versions = useLoad(() => api.get<{ versions: SongVersionDTO[] }>(`/api/admin/songs/${song.id}/versions`).then((r) => r.versions), [song.id]);

  const tabs: { key: DetailTab; label: string }[] = [
    { key: "details", label: "Details & licensing" },
    { key: "versions", label: `Versions & media${versions.data ? ` (${versions.data.length})` : ""}` },
    { key: "lyrics", label: "Lyrics" },
    { key: "ai", label: "AI vocal separation" },
    ...(canManage ? [{ key: "announce" as const, label: "Announce" }] : []),
  ];

  const refreshAll = () => {
    void versions.reload();
    onChanged();
  };

  return (
    <Modal title={`${song.title} - ${song.artist}`} onClose={onClose} wide>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "details" && <DetailsPanel song={song} canManage={canManage} onSaved={onChanged} onDeleted={onDeleted} />}
      {tab === "versions" && <VersionsPanel songId={song.id} canManage={canManage} versions={versions} onChanged={refreshAll} />}
      {tab === "lyrics" && <LyricsPanel versions={versions} canManage={canManage} onChanged={refreshAll} />}
      {tab === "ai" && <AiPanel songId={song.id} canManage={canManage} versions={versions.data ?? []} onFinished={refreshAll} openVersions={() => setTab("versions")} />}
      {tab === "announce" && <AnnouncePanel song={song} />}
    </Modal>
  );
}

// ---------------------------------------------------------------------------

function DetailsPanel({ song, canManage, onSaved, onDeleted }: { song: AdminSongDTO; canManage: boolean; onSaved: () => void; onDeleted: () => void }) {
  const [form, setForm] = useState({
    title: song.title,
    artist: song.artist,
    genre: song.genre ?? "",
    language: song.language ?? "",
    durationSeconds: song.durationSeconds?.toString() ?? "",
    licenseType: song.licenseType ?? "",
    licensedFrom: song.licensedFrom ?? "",
    licenseExpiresAt: song.licenseExpiresAt?.slice(0, 10) ?? "",
    isExplicit: song.isExplicit,
    isFeatured: song.isFeatured,
    isArchived: song.isArchived,
  });
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaver();
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    if (!form.title.trim() || !form.artist.trim()) return setError("Title and artist are required");
    const duration = form.durationSeconds ? Number(form.durationSeconds) : null;
    if (duration !== null && (!Number.isInteger(duration) || duration <= 0)) return setError("Duration must be a whole number of seconds");
    setError(null);
    const ok = await run(
      () =>
        api.patch(`/api/admin/songs/${song.id}`, {
          title: form.title.trim(),
          artist: form.artist.trim(),
          genre: form.genre.trim() || null,
          language: form.language.trim() || null,
          durationSeconds: duration,
          licenseType: form.licenseType.trim() || null,
          licensedFrom: form.licensedFrom.trim() || null,
          licenseExpiresAt: form.licenseExpiresAt || null,
          isExplicit: form.isExplicit,
          isFeatured: form.isFeatured,
          isArchived: form.isArchived,
        }),
      "Song saved"
    );
    if (ok) onSaved();
  }

  async function remove() {
    try {
      const r = await api.delete<{ archived?: boolean; reason?: string } | undefined>(`/api/admin/songs/${song.id}`);
      if (r?.archived) toast.success(r.reason ?? "Song archived instead of deleted");
      else toast.success("Song deleted");
      onDeleted();
    } catch (err) {
      toast.error(errorMessage(err, "Delete failed"));
    }
  }

  const d = !canManage;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Title" className="lg:col-span-2"><Input disabled={d} value={form.title} onChange={set("title")} /></Field>
        <Field label="Artist" className="lg:col-span-2"><Input disabled={d} value={form.artist} onChange={set("artist")} /></Field>
        <Field label="Genre"><Input disabled={d} value={form.genre} onChange={set("genre")} /></Field>
        <Field label="Language"><Input disabled={d} value={form.language} onChange={set("language")} /></Field>
        <Field label="Duration (seconds)"><Input disabled={d} type="number" min={1} value={form.durationSeconds} onChange={set("durationSeconds")} /></Field>
        <Field label="Source"><Input disabled value={humanize(song.source)} /></Field>
      </div>
      <Card title="Licensing" description="Where this track's rights come from and when they lapse.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="License type"><Input disabled={d} value={form.licenseType} onChange={set("licenseType")} /></Field>
          <Field label="Licensed from"><Input disabled={d} value={form.licensedFrom} onChange={set("licensedFrom")} /></Field>
          <Field label="Expires"><Input disabled={d} type="date" value={form.licenseExpiresAt} onChange={set("licenseExpiresAt")} /></Field>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Toggle disabled={d} checked={form.isFeatured} onChange={(v) => setForm({ ...form, isFeatured: v })} label="Venue Pick (featured)" description="Shown in the customer Discover panel." />
        <Toggle disabled={d} checked={form.isExplicit} onChange={(v) => setForm({ ...form, isExplicit: v })} label="Explicit content" description="Hidden when the venue hides explicit songs." />
        <Toggle disabled={d} checked={form.isArchived} onChange={(v) => setForm({ ...form, isArchived: v })} label="Archived" description="Archived songs can't be requested." />
      </div>
      <p className="text-xs text-white/35">
        Added {formatDateTime(song.createdAt)} · {song.requestCount} request{song.requestCount === 1 ? "" : "s"}
      </p>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {canManage && (
        <div className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-4">
          <ConfirmButton onConfirm={remove} title="Delete this song?" message="The song and its media files are removed. If it has request history it is archived instead, so play history stays intact." confirmLabel="Delete song">
            Delete song
          </ConfirmButton>
          <Button variant="primary" busy={busy} onClick={save}>
            Save changes
          </Button>
        </div>
      )}
      {canManage && <p className="text-[11px] text-white/30">Songs with request history are archived instead of deleted so play history stays intact.</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------

type VersionsState = { data: SongVersionDTO[] | null; error: string | null; loading: boolean; reload: () => Promise<void> };

const VERSION_KINDS: { key: Exclude<SongVersionKind, "YOUTUBE_STREAM">; label: string }[] = [
  { key: "VIDEO_KARAOKE", label: "Karaoke video" },
  { key: "AUDIO_INSTRUMENTAL", label: "Instrumental audio" },
  { key: "AUDIO_ORIGINAL", label: "Original (with vocals) audio" },
];

type UploadKind = "VIDEO" | "AUDIO_INSTRUMENTAL" | "AUDIO_ORIGINAL" | "AUDIO_GUIDE_VOCAL" | "AUDIO_LEAD_VOCAL";

const UPLOAD_KINDS_FOR: Record<SongVersionKind, { kind: UploadKind; label: string; accept: string }[]> = {
  VIDEO_KARAOKE: [{ kind: "VIDEO", label: "Video file", accept: ".mp4,.webm,.mov,.mkv,.m4v,video/*" }],
  AUDIO_INSTRUMENTAL: [
    { kind: "AUDIO_INSTRUMENTAL", label: "Instrumental track", accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*" },
    { kind: "AUDIO_GUIDE_VOCAL", label: "Guide vocal stem", accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*" },
    { kind: "AUDIO_LEAD_VOCAL", label: "Lead vocal stem", accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*" },
  ],
  AUDIO_ORIGINAL: [{ kind: "AUDIO_ORIGINAL", label: "Original audio (source for AI separation)", accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*" }],
  YOUTUBE_STREAM: [],
};

interface UploadedMedia {
  id: string;
  kind: string;
  file_path: string;
  file_size_bytes: number | null;
  versionLabel: string;
}

function VersionsPanel({ songId, canManage, versions, onChanged }: { songId: string; canManage: boolean; versions: VersionsState; onChanged: () => void }) {
  const [newVersion, setNewVersion] = useState({ label: "", kind: "VIDEO_KARAOKE" as SongVersionKind, isDefault: false, keyShiftCapable: false });
  const [uploads, setUploads] = useState<UploadedMedia[]>([]);
  const { busy, run } = useSaver();
  const toast = useToast();

  async function addVersion() {
    if (!newVersion.label.trim()) return toast.error("Give the version a label, e.g. 'Original key' or 'Acoustic'");
    const ok = await run(() => api.post(`/api/admin/songs/${songId}/versions`, { ...newVersion, label: newVersion.label.trim() }), "Version added");
    if (ok) {
      setNewVersion({ label: "", kind: "VIDEO_KARAOKE", isDefault: false, keyShiftCapable: false });
      onChanged();
    }
  }

  async function removeMedia(m: UploadedMedia) {
    const ok = await run(() => api.delete(`/api/admin/songs/${songId}/media/${m.id}`), "Media file removed");
    if (ok) {
      setUploads((u) => u.filter((x) => x.id !== m.id));
      onChanged();
    }
  }

  if (versions.error && !versions.data) return <ErrorState message={versions.error} onRetry={versions.reload} />;
  if (!versions.data) return <Loading />;

  return (
    <div className="space-y-4">
      {versions.data.length === 0 ? (
        <Empty>This song has no versions yet. Add one below (or upload a video - a karaoke video version is created automatically).</Empty>
      ) : (
        <div className="space-y-3">
          {versions.data.map((v) => (
            <VersionRow
              key={v.id}
              songId={songId}
              version={v}
              canManage={canManage}
              onChanged={onChanged}
              onUploaded={(m) => setUploads((u) => [{ ...m, versionLabel: v.label }, ...u])}
            />
          ))}
        </div>
      )}

      {canManage && versions.data.length === 0 && (
        <QuickVideoUpload songId={songId} onUploaded={(m) => {
          setUploads((u) => [{ ...m, versionLabel: "Karaoke Video" }, ...u]);
          onChanged();
        }} />
      )}

      {uploads.length > 0 && (
        <Card title="Uploaded this session" description="The API only returns a media file's id at upload time, so files can be removed from here until you close this song.">
          <ul className="space-y-1 text-xs">
            {uploads.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <span className="text-white/60">
                  {humanize(m.kind)} → {m.versionLabel} · {m.file_path.split("/").pop()}
                  {m.file_size_bytes ? ` · ${m.file_size_bytes >= 1_048_576 ? `${(m.file_size_bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(m.file_size_bytes / 1024))} KB`}` : ""}
                </span>
                <ConfirmButton small onConfirm={() => removeMedia(m)}>
                  Remove
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {canManage && (
        <Card title="Add a version" description="Each version is a separate playable take: a karaoke video, an instrumental (key-shiftable, can carry guide/lead vocal stems) or an original-vocal track used as the AI separation source.">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Label" className="lg:col-span-2">
              <Input value={newVersion.label} onChange={(e) => setNewVersion({ ...newVersion, label: e.target.value })} placeholder="e.g. Original key" />
            </Field>
            <Field label="Kind">
              <Select value={newVersion.kind} onChange={(e) => setNewVersion({ ...newVersion, kind: e.target.value as SongVersionKind })}>
                {VERSION_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="space-y-2">
              <Toggle checked={newVersion.isDefault} onChange={(v) => setNewVersion({ ...newVersion, isDefault: v })} label="Default" />
              <Toggle checked={newVersion.keyShiftCapable} onChange={(v) => setNewVersion({ ...newVersion, keyShiftCapable: v })} label="Key-shift capable" />
            </div>
            <Button variant="primary" busy={busy} onClick={addVersion}>
              Add version
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function VersionRow({ songId, version: v, canManage, onChanged, onUploaded }: {
  songId: string;
  version: SongVersionDTO;
  canManage: boolean;
  onChanged: () => void;
  onUploaded: (m: Omit<UploadedMedia, "versionLabel">) => void;
}) {
  const [label, setLabel] = useState(v.label);
  const [sortOrder, setSortOrder] = useState(String(v.sortOrder));
  const { busy, run } = useSaver();
  const toast = useToast();
  const kinds = UPLOAD_KINDS_FOR[v.kind];
  const [uploadKind, setUploadKind] = useState<UploadKind | "">(kinds[0]?.kind ?? "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLabel(v.label);
    setSortOrder(String(v.sortOrder));
  }, [v.label, v.sortOrder]);

  async function patch(body: Record<string, unknown>, msg: string) {
    const ok = await run(() => api.patch(`/api/admin/versions/${v.id}`, body), msg);
    if (ok) onChanged();
  }

  async function upload(file: File) {
    if (!uploadKind) return;
    setUploading(true);
    const form = new FormData();
    form.append("kind", uploadKind);
    form.append("versionId", v.id);
    form.append("file", file);
    try {
      const media = await api.upload<Omit<UploadedMedia, "versionLabel">>(`/api/admin/songs/${songId}/media`, form);
      toast.success(`${humanize(uploadKind)} uploaded to "${v.label}"`);
      onUploaded(media);
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    const ok = await run(() => api.delete(`/api/admin/versions/${v.id}`), "Version deleted");
    if (ok) onChanged();
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-white">{v.label}</span>
        <Badge>{humanize(v.kind)}</Badge>
        {v.isDefault && <Badge tone="gold">Default</Badge>}
        {v.keyShiftCapable && <Badge tone="blue">Key-shift</Badge>}
        {v.hasVideo && <Badge tone="green">Video</Badge>}
        {v.hasInstrumental && <Badge tone="green">{v.kind === "AUDIO_ORIGINAL" ? "Original audio" : "Instrumental"}</Badge>}
        {v.hasGuideVocal && <Badge tone="green">Guide vocal</Badge>}
        {v.hasLeadVocal && <Badge tone="green">Lead vocal</Badge>}
        {v.hasLyrics && <Badge tone="green">Lyrics {v.lyricsFormat}{v.lyricsFormat === "LRC" ? ` · ${v.cueCount} cues` : ""}</Badge>}
        {v.youtubeVideoId && <Badge>YouTube {v.youtubeVideoId}</Badge>}
        {!v.hasVideo && !v.hasInstrumental && v.kind !== "YOUTUBE_STREAM" && v.kind !== "AUDIO_ORIGINAL" && <Badge tone="amber">No media yet</Badge>}
      </div>

      {canManage && (
        <div className="mt-3 grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_100px_auto]">
          <Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
          <Field label="Sort order"><Input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            <Button
              busy={busy}
              disabled={label.trim() === v.label && sortOrder === String(v.sortOrder)}
              onClick={() => {
                const body: Record<string, unknown> = {};
                if (label.trim() !== v.label) body.label = label.trim();
                if (sortOrder !== String(v.sortOrder)) {
                  const n = Number(sortOrder);
                  if (!Number.isInteger(n)) return toast.error("Sort order must be a whole number");
                  body.sortOrder = n;
                }
                void patch(body, "Version updated");
              }}
            >
              Save
            </Button>
            {!v.isDefault && <Button onClick={() => patch({ isDefault: true }, `"${v.label}" is now the default version`)}>Make default</Button>}
            <Button onClick={() => patch({ keyShiftCapable: !v.keyShiftCapable }, v.keyShiftCapable ? "Key shift disabled" : "Key shift enabled")}>
              {v.keyShiftCapable ? "Disable key shift" : "Enable key shift"}
            </Button>
            <ConfirmButton onConfirm={remove}>Delete</ConfirmButton>
          </div>
        </div>
      )}

      {canManage && kinds.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <span className="text-xs text-white/40">Upload media:</span>
          {kinds.length > 1 ? (
            <Select value={uploadKind} onChange={(e) => setUploadKind(e.target.value as UploadKind)} className="max-w-xs" aria-label="Media kind">
              {kinds.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-xs text-white/60">{kinds[0].label}</span>
          )}
          <label className={`cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/75 hover:bg-white/10 ${uploading ? "pointer-events-none opacity-50" : ""}`}>
            {uploading ? "Uploading…" : "Choose file…"}
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept={kinds.find((k) => k.kind === uploadKind)?.accept}
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              data-testid={`upload-${v.id}`}
            />
          </label>
        </div>
      )}
    </div>
  );
}

function QuickVideoUpload({ songId, onUploaded }: { songId: string; onUploaded: (m: Omit<UploadedMedia, "versionLabel">) => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function upload(file: File) {
    setBusy(true);
    const form = new FormData();
    form.append("kind", "VIDEO");
    form.append("file", file);
    try {
      onUploaded(await api.upload(`/api/admin/songs/${songId}/media`, form));
      toast.success("Video uploaded");
    } catch (err) {
      toast.error(errorMessage(err, "Upload failed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className={`inline-block cursor-pointer rounded-lg bg-(--color-gold-500) px-4 py-2 text-sm font-semibold text-black ${busy ? "opacity-50" : ""}`}>
      {busy ? "Uploading…" : "Upload karaoke video"}
      <input type="file" accept=".mp4,.webm,.mov,.mkv,.m4v,video/*" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </label>
  );
}

// ---------------------------------------------------------------------------

function LyricsPanel({ versions, canManage, onChanged }: { versions: VersionsState; canManage: boolean; onChanged: () => void }) {
  const [versionId, setVersionId] = useState<string>("");
  const list = versions.data ?? [];
  useEffect(() => {
    if (!versionId && list.length > 0) setVersionId((list.find((v) => v.isDefault) ?? list[0]).id);
  }, [list, versionId]);

  if (versions.error && !versions.data) return <ErrorState message={versions.error} onRetry={versions.reload} />;
  if (!versions.data) return <Loading />;
  if (list.length === 0) return <Empty>Lyrics attach to a version. Add a version (or upload a video) first.</Empty>;

  return (
    <div className="space-y-3">
      <Field label="Version">
        <Select value={versionId} onChange={(e) => setVersionId(e.target.value)} className="max-w-md">
          {list.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label} ({humanize(v.kind)}){v.hasLyrics ? ` - has ${v.lyricsFormat} lyrics` : ""}
            </option>
          ))}
        </Select>
      </Field>
      {versionId && <LyricsEditor key={versionId} versionId={versionId} canManage={canManage} onChanged={onChanged} />}
    </div>
  );
}

// ---------------------------------------------------------------------------

const JOB_TONE: Record<AiJobDTO["status"], "neutral" | "blue" | "green" | "red"> = { QUEUED: "neutral", PROCESSING: "blue", READY: "green", FAILED: "red" };

function AiPanel({ songId, canManage, versions, onFinished, openVersions }: {
  songId: string;
  canManage: boolean;
  versions: SongVersionDTO[];
  onFinished: () => void;
  openVersions: () => void;
}) {
  const jobs = useLoad(() => api.get<{ jobs: AiJobDTO[] }>(`/api/admin/songs/${songId}/ai-jobs`).then((r) => r.jobs), [songId]);
  const { busy, run } = useSaver();
  const inFlight = (jobs.data ?? []).filter((j) => j.status === "QUEUED" || j.status === "PROCESSING");
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;
  const setJobs = jobs.setData;

  // Poll each running job by id until it settles.
  const inFlightKey = inFlight.map((j) => j.id).join(",");
  useEffect(() => {
    if (!inFlightKey) return;
    const ids = inFlightKey.split(",");
    const t = setInterval(async () => {
      const updated = await Promise.all(ids.map((id) => api.get<AiJobDTO>(`/api/admin/ai-jobs/${id}`).catch(() => null)));
      let settled = false;
      setJobs((prev) =>
        prev?.map((j) => {
          const u = updated.find((x) => x?.id === j.id);
          if (u && (u.status === "READY" || u.status === "FAILED") && j.status !== u.status) settled = true;
          return u ?? j;
        }) ?? prev
      );
      if (settled || updated.some((u) => u && (u.status === "READY" || u.status === "FAILED"))) finishedRef.current();
    }, 1500);
    return () => clearInterval(t);
  }, [inFlightKey, setJobs]);

  const hasOriginal = versions.some((v) => v.kind === "AUDIO_ORIGINAL");

  async function start() {
    const ok = await run(async () => {
      const job = await api.post<AiJobDTO>(`/api/admin/songs/${songId}/ai-jobs`);
      setJobs((prev) => [job, ...(prev ?? [])]);
    }, "AI separation job queued");
    if (!ok) void jobs.reload();
  }

  return (
    <div className="space-y-4">
      <Notice>
        Separates an uploaded <strong>original-vocal</strong> track into an instrumental plus a guide-vocal stem, saved as a new instrumental version. Upload the source first under
        Versions &amp; media → add an &quot;Original (with vocals) audio&quot; version → upload its audio.
      </Notice>
      {canManage && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" busy={busy} disabled={inFlight.length > 0} onClick={start}>
            {inFlight.length > 0 ? "A job is running…" : "Start vocal separation"}
          </Button>
          {!hasOriginal && (
            <span className="text-xs text-amber-300">
              No original-audio version yet. <LinkButton onClick={openVersions}>Add one</LinkButton>
            </span>
          )}
        </div>
      )}
      {jobs.error && !jobs.data ? (
        <ErrorState message={jobs.error} onRetry={jobs.reload} />
      ) : !jobs.data ? (
        <Loading />
      ) : jobs.data.length === 0 ? (
        <Empty>No AI jobs have been run for this song.</Empty>
      ) : (
        <div className="space-y-2">
          {jobs.data.map((j) => {
            const resultVersion = versions.find((v) => v.id === j.resultVersionId);
            return (
              <div key={j.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3" data-testid="ai-job">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={JOB_TONE[j.status]}>{j.status}</Badge>
                    {j.isStub && <Badge tone="amber">Stub pipeline - test output, not a real separation</Badge>}
                  </div>
                  <span className="text-xs text-white/40">Created {formatDateTime(j.createdAt)}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full transition-all ${j.status === "FAILED" ? "bg-rose-500" : j.status === "READY" ? "bg-emerald-500" : "bg-(--color-gold-500)"}`}
                    style={{ width: `${Math.max(0, Math.min(100, j.progressPercent))}%` }}
                  />
                </div>
                <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-white/45">
                  <span>{j.progressPercent}%</span>
                  <span>
                    {j.startedAt && `Started ${formatDateTime(j.startedAt)}`}
                    {j.completedAt && ` · Finished ${formatDateTime(j.completedAt)}`}
                  </span>
                </div>
                {j.errorMessage && <p className="mt-2 text-xs text-rose-300">{j.errorMessage}</p>}
                {j.status === "READY" && (
                  <p className="mt-2 text-xs text-emerald-300">
                    Result: {resultVersion ? `version "${resultVersion.label}"` : j.resultVersionId ? "a new version" : "no version recorded"}
                    {resultVersion && (
                      <>
                        {" "}
                        ({[resultVersion.hasInstrumental && "instrumental", resultVersion.hasGuideVocal && "guide vocal"].filter(Boolean).join(" + ") || "no stems"})
                      </>
                    )}
                    {" - "}
                    <LinkButton onClick={openVersions}>view versions</LinkButton>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function AnnouncePanel({ song }: { song: AdminSongDTO }) {
  const [segment, setSegment] = useState<CustomerSegmentKey | "">("");
  const [result, setResult] = useState<number | null>(null);
  const { busy, run } = useSaver();

  async function announce() {
    await run(async () => {
      const r = await api.post<{ recipientCount: number }>(`/api/admin/new-songs/${song.id}/announce`, segment ? { segment } : {});
      setResult(r.recipientCount);
    }, "Announcement sent");
  }

  return (
    <div className="max-w-xl space-y-4">
      <p className="text-sm text-white/55">
        Sends an in-app &quot;New song added!&quot; notification about <strong className="text-white">{song.title}</strong> to customers. Customers who turned off in-app notifications
        are skipped automatically.
      </p>
      <Field label="Audience">
        <Select value={segment} onChange={(e) => setSegment(e.target.value as CustomerSegmentKey | "")}>
          <option value="">Every customer of this venue</option>
          {CUSTOMER_SEGMENTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Button variant="primary" busy={busy} onClick={announce}>
        Announce new song
      </Button>
      {result !== null && <p className="text-sm text-emerald-300">Delivered to {result} customer{result === 1 ? "" : "s"}.</p>}
    </div>
  );
}
