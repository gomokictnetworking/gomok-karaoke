"use client";

import { useState } from "react";
import type { SongSuggestionDTO, SuggestionStatus } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDate, humanize, useLoad } from "@/lib/adminApi";
import { Badge, Button, DataTable, Empty, Field, Input, LoadState, Modal, PageHeader, Select, Tabs, num, useSaver, useToast } from "./ui";

const STATUSES: SuggestionStatus[] = ["SUGGESTED", "UNDER_REVIEW", "APPROVED", "ADDED", "UNAVAILABLE", "REJECTED"];
const TONE: Record<SuggestionStatus, "neutral" | "blue" | "gold" | "green" | "red" | "amber"> = {
  SUGGESTED: "neutral", UNDER_REVIEW: "blue", APPROVED: "gold", ADDED: "green", UNAVAILABLE: "amber", REJECTED: "red",
};

export default function SuggestionsTab({ canManage }: ScreenProps) {
  const [status, setStatus] = useState<SuggestionStatus | "ALL">("ALL");
  const list = useLoad(() => api.get<{ suggestions: SongSuggestionDTO[] }>(`/api/admin/suggestions${status === "ALL" ? "" : `?status=${status}`}`).then((r) => r.suggestions), [status]);
  const [editing, setEditing] = useState<SongSuggestionDTO | null>(null);

  return (
    <div>
      <PageHeader title="Song suggestions" description="Songs customers asked the venue to add, ranked by demand. Marking one as Added notifies everyone who asked for it." />
      <Tabs tabs={[{ key: "ALL" as const, label: "All" }, ...STATUSES.map((s) => ({ key: s, label: humanize(s) }))]} value={status} onChange={setStatus} />
      <LoadState state={list}>
        {(items) =>
          items.length === 0 ? <Empty title="No suggestions" icon="♪">{status === "ALL" ? "Customers haven't suggested any songs yet." : `Nothing is ${humanize(status).toLowerCase()}.`}</Empty> : (
            <DataTable numeric={[2, 3]} head={["Song", "Status", "Requests", "Customers", "First asked", "Latest", ""]}>
              {items.map((s) => (
                <tr key={s.id}>
                  <td><div className="font-medium text-white">{s.title}</div><div className="text-xs text-white/45">{s.artist}</div></td>
                  <td><Badge tone={TONE[s.status]}>{humanize(s.status)}</Badge></td>
                  <td className={`${num} text-white/75`}>{s.totalSuggestionCount}</td>
                  <td className={`${num} text-white/75`}>{s.uniqueCustomerCount}</td>
                  <td className="text-white/45">{formatDate(s.firstSuggestedAt)}</td>
                  <td className="text-white/45">{formatDate(s.latestSuggestionAt)}</td>
                  <td className="text-right">{canManage && <Button size="sm" onClick={() => setEditing(s)}>Update</Button>}</td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
      {editing && <UpdateModal s={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void list.reload(); }} />}
    </div>
  );
}

function UpdateModal({ s, onClose, onSaved }: { s: SongSuggestionDTO; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState<SuggestionStatus>(s.status);
  const [notes, setNotes] = useState("");
  const [songQuery, setSongQuery] = useState(`${s.title}`);
  const [songs, setSongs] = useState<{ id: string; title: string; artist: string }[] | null>(null);
  const [songId, setSongId] = useState(s.createdSongId ?? "");
  const { busy, run } = useSaver();
  const toast = useToast();

  async function findSongs() {
    try {
      const r = await api.get<{ songs: { id: string; title: string; artist: string }[] }>(`/api/admin/songs?q=${encodeURIComponent(songQuery.trim())}`);
      setSongs(r.songs.slice(0, 20));
    } catch {
      toast.error("Song search failed");
    }
  }

  async function save() {
    const body: Record<string, unknown> = { status };
    if (notes.trim()) body.notes = notes.trim();
    if (songId) body.createdSongId = songId;
    const ok = await run(() => api.patch(`/api/admin/suggestions/${s.id}`, body), status === "ADDED" ? "Marked as added - requesters have been notified" : "Suggestion updated");
    if (ok) onSaved();
  }

  return (
    <Modal title={`${s.title} - ${s.artist}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <Field label="Status">
          <Select value={status} onChange={(e) => setStatus(e.target.value as SuggestionStatus)}>
            {STATUSES.map((x) => <option key={x} value={x}>{humanize(x)}</option>)}
          </Select>
        </Field>
        {status === "ADDED" && (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <Field label="Link the library song (optional)">
              <div className="flex gap-2">
                <Input value={songQuery} onChange={(e) => setSongQuery(e.target.value)} />
                <Button onClick={findSongs}>Search</Button>
              </div>
            </Field>
            {songs && (
              <Select className="mt-2" value={songId} onChange={(e) => setSongId(e.target.value)} aria-label="Library song">
                <option value="">Don&apos;t link a song</option>
                {songs.map((x) => <option key={x.id} value={x.id}>{x.title} - {x.artist}</option>)}
              </Select>
            )}
            <p className="mt-2 text-[11px] text-white/35">Everyone who suggested it gets an in-app &quot;now available&quot; notification.</p>
          </div>
        )}
        <Field label="Internal notes (optional)"><Input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
