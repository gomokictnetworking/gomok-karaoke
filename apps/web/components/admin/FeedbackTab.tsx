"use client";

import { useState } from "react";
import type { AdminFeedbackDTO, FeedbackCategory, FeedbackStatus, FeedbackSummaryDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, humanize, useLoad } from "@/lib/adminApi";
import { Badge, Button, Empty, Field, LoadState, Modal, PageHeader, Select, Stat, Textarea, useSaver } from "./ui";

const STATUSES: FeedbackStatus[] = ["NEW", "REVIEWED", "IN_PROGRESS", "RESOLVED", "DISMISSED"];
const CATEGORIES: FeedbackCategory[] = ["OVERALL", "KARAOKE", "SONG_QUALITY", "OPERATOR_SERVICE", "MENU"];
const TONE: Record<FeedbackStatus, "amber" | "blue" | "gold" | "green" | "neutral"> = { NEW: "amber", REVIEWED: "blue", IN_PROGRESS: "gold", RESOLVED: "green", DISMISSED: "neutral" };

function Stars({ n }: { n: number | null }) {
  if (n === null) return <span className="text-xs text-white/30">No rating</span>;
  return <span className="tracking-tight text-(--color-gold-400)" aria-label={`${n} of 5`}>{"★".repeat(n)}<span className="text-white/15">{"★".repeat(Math.max(0, 5 - n))}</span></span>;
}

export default function FeedbackTab(_props: ScreenProps) {
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const summary = useLoad(() => api.get<FeedbackSummaryDTO>("/api/admin/feedback/summary"));
  const list = useLoad(() => {
    const p = new URLSearchParams();
    if (status) p.set("status", status);
    if (category) p.set("category", category);
    return api.get<{ feedback: AdminFeedbackDTO[] }>(`/api/admin/feedback?${p}`).then((r) => r.feedback);
  }, [status, category]);
  const [open, setOpen] = useState<AdminFeedbackDTO | null>(null);

  return (
    <div>
      <PageHeader title="Customer feedback" description="Ratings, comments and private complaints. Triage them and keep notes on what was done." />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="New" value={summary.data?.newCount ?? "–"} tone={summary.data?.newCount ? "warn" : undefined} />
        <Stat label="Open private complaints" value={summary.data?.privateComplaintOpenCount ?? "–"} tone={summary.data?.privateComplaintOpenCount ? "bad" : undefined} />
        <Stat label="Average rating" value={summary.data?.averageRating != null ? summary.data.averageRating.toFixed(1) : "–"} hint="Out of 5" tone="gold" />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-[200px]" aria-label="Status filter">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="max-w-[220px]" aria-label="Category filter">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}
        </Select>
      </div>
      <LoadState state={list}>
        {(items) =>
          items.length === 0 ? <Empty title="No feedback" icon="✉">{status || category ? "Nothing matches these filters." : "Customer feedback shows up here."}</Empty> : (
            <div className="space-y-2">
              {items.map((f) => (
                <button key={f.id} onClick={() => setOpen(f)} className="block w-full rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-4 text-left transition-colors duration-150 hover:border-white/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONE[f.status]}>{humanize(f.status)}</Badge>
                      <Badge>{humanize(f.category)}</Badge>
                      {f.isPrivateComplaint && <Badge tone="red">Private complaint</Badge>}
                      {f.wantsFollowup && <Badge tone="blue">Wants follow-up</Badge>}
                      <Stars n={f.rating} />
                    </div>
                    <span className="text-xs text-white/40">{formatDateTime(f.createdAt)}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-white/75">{f.comment || <span className="text-white/30">No comment</span>}</p>
                  <p className="mt-1 text-xs text-white/40">{f.customerName ?? "Anonymous"}{f.adminNotes ? " · has notes" : ""}</p>
                </button>
              ))}
            </div>
          )
        }
      </LoadState>
      {open && <FeedbackModal f={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); void list.reload(); void summary.reload(); }} />}
    </div>
  );
}

function FeedbackModal({ f, onClose, onSaved }: { f: AdminFeedbackDTO; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState<FeedbackStatus>(f.status);
  const [category, setCategory] = useState<FeedbackCategory>(f.category);
  const [notes, setNotes] = useState(f.adminNotes ?? "");
  const { busy, run } = useSaver();
  async function save() {
    const body: Record<string, unknown> = {};
    if (status !== f.status) body.status = status;
    if (category !== f.category) body.category = category;
    if (notes.trim() !== (f.adminNotes ?? "")) body.adminNotes = notes.trim();
    if (Object.keys(body).length === 0) return onClose();
    const ok = await run(() => api.patch(`/api/admin/feedback/${f.id}`, body), "Feedback updated");
    if (ok) onSaved();
  }
  return (
    <Modal title="Feedback" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-2"><Stars n={f.rating} />{f.isPrivateComplaint && <Badge tone="red">Private complaint</Badge>}</div>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-white/80">{f.comment || "No comment."}</p>
          <p className="mt-2 text-xs text-white/40">
            {f.customerName ?? "Anonymous"} · {formatDateTime(f.createdAt)}
            {f.resolvedAt && ` · resolved ${formatDateTime(f.resolvedAt)}`}
          </p>
          {(f.wantsFollowup || f.contactPhone || f.contactEmail) && (
            <div className="mt-2 rounded-lg border border-sky-500/20 bg-sky-500/[0.06] p-2 text-xs text-sky-200">
              {f.wantsFollowup ? "Wants a follow-up. " : ""}Contact: {[f.contactPhone, f.contactEmail].filter(Boolean).join(" · ") || "none given"}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)}>{STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</Select></Field>
          <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value as FeedbackCategory)}>{CATEGORIES.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
        </div>
        <Field label="Internal notes"><Textarea rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was done about this?" /></Field>
      </div>
    </Modal>
  );
}
