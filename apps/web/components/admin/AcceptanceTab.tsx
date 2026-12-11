"use client";

import { useEffect, useState } from "react";
import type { AcceptanceMode, AdminSongDTO, PendingApprovalDTO, RequestAcceptanceRulesDTO, TableDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, Empty, Field, Input, LoadState, Modal, PageHeader, Toggle, useSaver, useToast } from "./ui";

const MODES: { key: AcceptanceMode; label: string; text: string }[] = [
  { key: "AUTOMATIC", label: "Automatic", text: "Every request goes straight into the queue." },
  { key: "MANUAL", label: "Manual", text: "Every request waits for an operator to approve it." },
  { key: "HYBRID", label: "Hybrid", text: "Auto-approve by default, but apply the rules below." },
];

export default function AcceptanceTab({ canManage }: ScreenProps) {
  const rules = useLoad(() => api.get<RequestAcceptanceRulesDTO>("/api/admin/acceptance-rules"));
  const pending = useLoad(() => api.get<{ pending: PendingApprovalDTO[] }>("/api/admin/pending-approvals").then((r) => r.pending));
  const tables = useLoad(() => api.get<{ tables: TableDTO[] }>("/api/tables").then((r) => r.tables));
  const [form, setForm] = useState<RequestAcceptanceRulesDTO | null>(null);
  const [songNames, setSongNames] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState<PendingApprovalDTO | null>(null);
  const { busy, run } = useSaver();
  const reloadPending = pending.reload;

  useEffect(() => {
    if (rules.data) setForm(rules.data);
  }, [rules.data]);

  // Keep the approval queue fresh without a manual refresh.
  useEffect(() => {
    const t = setInterval(() => void reloadPending(), 15000);
    return () => clearInterval(t);
  }, [reloadPending]);

  async function save() {
    if (!form) return;
    await run(async () => rules.setData(await api.patch<RequestAcceptanceRulesDTO>("/api/admin/acceptance-rules", form)), "Acceptance rules saved");
  }

  async function approve(p: PendingApprovalDTO) {
    const ok = await run(() => api.post(`/api/admin/pending-approvals/${p.id}/approve`), `Approved "${p.songTitle}" for ${p.singerName}`);
    if (ok) void pending.reload();
  }

  const d = !canManage;
  return (
    <div>
      <PageHeader title="Request acceptance & approvals" description="Decide which song requests go straight into the queue and which wait for staff approval." />

      <Card
        className="mb-6"
        title={<span className="flex items-center gap-2">Waiting for approval {pending.data && pending.data.length > 0 && <Badge tone="amber">{pending.data.length}</Badge>}</span>}
        description="Refreshes every 15 seconds."
        actions={<Button size="sm" onClick={pending.reload}>Refresh</Button>}
      >
        <LoadState state={pending} rows={2}>
          {(list) =>
            list.length === 0 ? <Empty title="Nothing waiting" icon="✓">New requests that need approval show up here.</Empty> : (
              <div className="space-y-2">
                {list.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <div className="min-w-0">
                      <div className="font-medium text-white">{p.songTitle} <span className="font-normal text-white/45">- {p.songArtist}</span></div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-white/50">
                        <span>{p.singerName}</span>
                        {p.requestType !== "SOLO" && <Badge tone="blue">{p.requestType}{p.participantNames.length ? `: ${p.participantNames.join(", ")}` : ""}</Badge>}
                        {p.tableLabel && <span>· {p.tableLabel}</span>}
                        {p.stationName && <span>· Station {p.stationName}</span>}
                        {p.customerId && <Badge>Signed-in customer</Badge>}
                        <span>· {formatDateTime(p.createdAt)}</span>
                      </div>
                      {p.privateNote && <div className="mt-1 text-xs text-amber-200/80">Note: {p.privateNote}</div>}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="danger" onClick={() => setRejecting(p)}>Reject</Button>
                      <Button size="sm" variant="primary" busy={busy} onClick={() => approve(p)}>Approve</Button>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </LoadState>
      </Card>

      <LoadState state={rules} rows={3}>
        {() =>
          form && (
            <div className="space-y-5">
              <Card title="Acceptance mode" actions={canManage && <Button variant="primary" busy={busy} onClick={save}>Save rules</Button>}>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {MODES.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      disabled={d}
                      onClick={() => setForm({ ...form, mode: m.key })}
                      className={`rounded-xl border p-4 text-left transition-colors duration-150 disabled:cursor-not-allowed ${form.mode === m.key ? "border-(--color-gold-500)/70 bg-(--color-gold-500)/[0.06]" : "border-white/10 hover:border-white/25"}`}
                    >
                      <div className="flex items-center gap-2 text-sm font-medium text-white">
                        <span className={`h-3.5 w-3.5 rounded-full border-2 ${form.mode === m.key ? "border-(--color-gold-500) bg-(--color-gold-500)" : "border-white/30"}`} />
                        {m.label}
                      </div>
                      <p className="mt-1 text-xs text-white/45">{m.text}</p>
                    </button>
                  ))}
                </div>
              </Card>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card title="Who needs approval">
                  <div className="space-y-4">
                    <Toggle disabled={d} checked={form.memberAutoApprove} onChange={(v) => setForm({ ...form, memberAutoApprove: v })} label="Auto-approve members" description="Customers with an active membership skip approval." />
                    <Toggle disabled={d} checked={form.guestRequiresApproval} onChange={(v) => setForm({ ...form, guestRequiresApproval: v })} label="Guests require approval" description="Requests from people who aren't signed in wait for staff." />
                    <Toggle disabled={d} checked={form.customerVersionChoiceEnabled} onChange={(v) => setForm({ ...form, customerVersionChoiceEnabled: v })} label="Customers can choose the song version" description="Off keeps version selection operator-only (phones and request stations)." />
                  </div>
                </Card>
                <Card title="Tables requiring approval" description="Requests from these tables always wait for staff.">
                  {!tables.data ? <p className="text-xs text-white/40">Loading tables…</p> : tables.data.length === 0 ? <p className="text-xs text-white/40">No tables.</p> : (
                    <div className="flex flex-wrap gap-2">
                      {tables.data.map((t) => {
                        const on = form.tablesRequiringApproval.includes(t.code);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            disabled={d}
                            aria-pressed={on}
                            onClick={() => setForm({ ...form, tablesRequiringApproval: on ? form.tablesRequiringApproval.filter((c) => c !== t.code) : [...form.tablesRequiringApproval, t.code] })}
                            className={`rounded-lg border px-3 py-1.5 text-sm transition-colors duration-150 disabled:cursor-not-allowed ${on ? "border-(--color-gold-500)/70 bg-(--color-gold-500)/10 text-(--color-gold-400)" : "border-white/10 text-white/55 hover:border-white/25"}`}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>
              <RestrictedSongs ids={form.restrictedSongIds} names={songNames} setNames={setSongNames} disabled={d} onChange={(ids) => setForm({ ...form, restrictedSongIds: ids })} />
              {canManage && <div className="flex justify-end"><Button variant="primary" busy={busy} onClick={save}>Save rules</Button></div>}
            </div>
          )
        }
      </LoadState>
      {rejecting && <RejectModal entry={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); void pending.reload(); }} />}
    </div>
  );
}

function RestrictedSongs({ ids, names, setNames, disabled, onChange }: {
  ids: string[];
  names: Record<string, string>;
  setNames: (n: Record<string, string>) => void;
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AdminSongDTO[]>([]);

  // Resolve titles for already-restricted ids once (search returns up to 200, which covers small libraries).
  useEffect(() => {
    if (ids.length === 0 || ids.every((id) => names[id])) return;
    api.get<{ songs: AdminSongDTO[] }>("/api/admin/songs?q=").then((r) => {
      const map = { ...names };
      r.songs.forEach((s) => (map[s.id] = `${s.title} - ${s.artist}`));
      setNames(map);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(",")]);

  useEffect(() => {
    if (!q.trim()) return setResults([]);
    const t = setTimeout(() => {
      api.get<{ songs: AdminSongDTO[] }>(`/api/admin/songs?q=${encodeURIComponent(q.trim())}`).then((r) => setResults(r.songs.slice(0, 8))).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <Card title="Restricted songs" description="Requests for these songs always need approval, whatever the mode.">
      {!disabled && (
        <div className="relative mb-3 max-w-md">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a song to restrict…" aria-label="Search songs to restrict" />
          {results.length > 0 && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-white/10 bg-(--color-ink-800) shadow-xl">
              {results.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={ids.includes(s.id)}
                  onClick={() => {
                    setNames({ ...names, [s.id]: `${s.title} - ${s.artist}` });
                    onChange([...ids, s.id]);
                    setQ("");
                  }}
                  className="block w-full px-3 py-2 text-left text-sm text-white/80 transition-colors duration-150 hover:bg-white/5 disabled:opacity-40"
                >
                  {s.title} <span className="text-white/40">- {s.artist}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {ids.length === 0 ? <p className="text-xs text-white/35">No restricted songs.</p> : (
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => (
            <span key={id} className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-sm text-white/75">
              {names[id] ?? `Song ${id.slice(0, 8)}…`}
              {!disabled && <button className="text-white/35 hover:text-rose-300" aria-label="Remove" onClick={() => onChange(ids.filter((x) => x !== id))}>✕</button>}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}

function RejectModal({ entry, onClose, onDone }: { entry: PendingApprovalDTO; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const { busy, run } = useSaver();
  return (
    <Modal
      title={`Reject "${entry.songTitle}"?`}
      onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} onClick={async () => {
        const ok = await run(() => api.post(`/api/admin/pending-approvals/${entry.id}/reject`, reason.trim() ? { reason: reason.trim() } : {}), "Request rejected");
        if (ok) onDone();
      }}>Reject request</Button></>}
    >
      <p className="mb-3 text-sm text-white/55">Requested by {entry.singerName}{entry.tableLabel ? ` at ${entry.tableLabel}` : ""}.</p>
      <Field label="Reason (optional)"><Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Not suitable for tonight's event" autoFocus /></Field>
    </Modal>
  );
}
