"use client";

import { useState } from "react";
import type { VenueEventDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, fromLocalInput, toLocalInput, useLoad } from "@/lib/adminApi";
import { Badge, Button, ConfirmButton, Empty, Field, Input, LoadState, Modal, PageHeader, Textarea, Toggle, useSaver, useToast } from "./ui";

export default function EventsTab({ canManage }: ScreenProps) {
  const events = useLoad(() => api.get<{ events: VenueEventDTO[] }>("/api/admin/events").then((r) => r.events));
  const [editing, setEditing] = useState<VenueEventDTO | "new" | null>(null);
  const { run } = useSaver();
  const now = Date.now();

  return (
    <div>
      <PageHeader
        title="Events"
        description="Theme nights, competitions and private bookings. Public events appear in the customer app."
        actions={canManage && <Button variant="primary" onClick={() => setEditing("new")}>+ New event</Button>}
      />
      <LoadState state={events}>
        {(list) =>
          list.length === 0 ? <Empty title="No events scheduled" icon="◷">{canManage ? "Create your first event." : undefined}</Empty> : (
            <div className="space-y-3">
              {list.map((e) => {
                const start = new Date(e.startsAt);
                const past = (e.endsAt ? new Date(e.endsAt).getTime() : start.getTime()) < now;
                return (
                  <div key={e.id} className={`flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-4 ${past ? "opacity-55" : ""}`}>
                    <div className="flex w-16 shrink-0 flex-col items-center rounded-xl border border-white/10 bg-white/[0.03] py-2">
                      <span className="text-[10px] tracking-wider text-(--color-gold-400) uppercase">{start.toLocaleString(undefined, { month: "short" })}</span>
                      <span className="text-xl font-semibold text-white tabular-nums">{start.getDate()}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-white">{e.title}</span>
                        {e.isPublic ? <Badge tone="green">Public</Badge> : <Badge>Private</Badge>}
                        {past && <Badge>Past</Badge>}
                      </div>
                      <div className="mt-0.5 text-xs text-white/45">{formatDateTime(e.startsAt)}{e.endsAt ? ` → ${formatDateTime(e.endsAt)}` : ""}</div>
                      {e.description && <p className="mt-1 line-clamp-2 text-sm text-white/60">{e.description}</p>}
                    </div>
                    {canManage && (
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => setEditing(e)}>Edit</Button>
                        <ConfirmButton small title={`Delete "${e.title}"?`} confirmLabel="Delete event" onConfirm={async () => {
                          const ok = await run(() => api.delete(`/api/admin/events/${e.id}`), "Event deleted");
                          if (ok) void events.reload();
                        }}>Delete</ConfirmButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        }
      </LoadState>
      {editing && <EventModal event={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void events.reload(); }} />}
    </div>
  );
}

function EventModal({ event, onClose, onSaved }: { event: VenueEventDTO | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    title: event?.title ?? "",
    description: event?.description ?? "",
    startsAt: toLocalInput(event?.startsAt),
    endsAt: toLocalInput(event?.endsAt),
    isPublic: event?.isPublic ?? true,
  });
  const { busy, run } = useSaver();
  const toast = useToast();

  async function save() {
    if (!f.title.trim()) return toast.error("Title is required");
    const startsAt = fromLocalInput(f.startsAt);
    if (!startsAt) return toast.error("Start date/time is required");
    const endsAt = fromLocalInput(f.endsAt);
    if (endsAt && endsAt <= startsAt) return toast.error("The event must end after it starts");
    const body: Record<string, unknown> = { title: f.title.trim(), description: f.description.trim(), startsAt, isPublic: f.isPublic };
    if (endsAt) body.endsAt = endsAt;
    const ok = await run(() => (event ? api.patch(`/api/admin/events/${event.id}`, body) : api.post("/api/admin/events", body)), event ? "Event saved" : "Event created");
    if (ok) onSaved();
  }

  return (
    <Modal title={event ? "Edit event" : "New event"} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save event</Button></>}>
      <div className="space-y-3">
        <Field label="Title"><Input value={f.title} maxLength={160} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus /></Field>
        <Field label="Description"><Textarea rows={4} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts"><Input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label="Ends (optional)" hint={event?.endsAt ? "An existing end time can be changed but not cleared." : undefined}><Input type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>
        <Toggle checked={f.isPublic} onChange={(v) => setF({ ...f, isPublic: v })} label="Public" description="Shown to customers in the app. Private events are for staff planning only." />
      </div>
    </Modal>
  );
}
