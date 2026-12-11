"use client";

import { useState } from "react";
import type { AnnouncementType, BroadcastAnnouncementResultDTO, CustomerSegmentKey } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, humanize } from "@/lib/adminApi";
import { CUSTOMER_SEGMENTS } from "@/lib/adminSegments";
import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea, useSaver, useToast } from "./ui";

const TYPES: AnnouncementType[] = ["GENERAL", "EVENT", "PROMOTION", "NEW_SONG", "MEMBERSHIP", "BIRTHDAY", "SUGGESTION_AVAILABLE"];
// Mirrors notificationService.isMarketingAnnouncement on the server: these only reach opted-in customers.
const MARKETING: AnnouncementType[] = ["PROMOTION"];

export default function AnnouncementsTab({ navigate }: ScreenProps) {
  const fromHash = typeof window !== "undefined" ? new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("segment") : null;
  const [type, setType] = useState<AnnouncementType>("GENERAL");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [segment, setSegment] = useState<CustomerSegmentKey | "">((fromHash as CustomerSegmentKey) ?? "");
  const [sent, setSent] = useState<{ title: string; audience: string; result: BroadcastAnnouncementResultDTO }[]>([]);
  const { busy, run } = useSaver();
  const toast = useToast();

  async function send() {
    if (!title.trim() || !body.trim()) return toast.error("Title and message are both required");
    const audience = segment ? CUSTOMER_SEGMENTS.find((s) => s.key === segment)?.label ?? segment : "All customers";
    await run(async () => {
      const result = await api.post<BroadcastAnnouncementResultDTO>("/api/admin/announcements", { type, title: title.trim(), body: body.trim(), segment: segment || null });
      setSent((s) => [{ title: title.trim(), audience, result }, ...s]);
      toast.success(`Sent to ${result.recipientCount} customer${result.recipientCount === 1 ? "" : "s"}`);
      setTitle("");
      setBody("");
    });
  }

  return (
    <div>
      <PageHeader title="Announcements" description="Send an in-app notification to every customer or to one segment. It appears in the Updates area of the customer app." />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        <Card title="Compose">
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Type"><Select value={type} onChange={(e) => setType(e.target.value as AnnouncementType)}>{TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</Select></Field>
              <Field label="Audience">
                <Select value={segment} onChange={(e) => setSegment(e.target.value as CustomerSegmentKey | "")}>
                  <option value="">All customers of this venue</option>
                  {CUSTOMER_SEGMENTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              </Field>
            </div>
            <Field label={`Title (${title.length}/160)`}><Input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="Ladies' night this Friday!" /></Field>
            <Field label={`Message (${body.length}/2000)`}><Textarea rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Free entry for…" /></Field>
            {MARKETING.includes(type) && <Notice tone="warn">Promotion announcements are treated as marketing and only reach customers who gave marketing consent.</Notice>}
            <div className="flex items-center justify-between gap-3">
              <button className="text-xs text-(--color-gold-400) hover:underline" onClick={() => navigate("segments")}>See segment sizes</button>
              <Button variant="primary" busy={busy} onClick={send}>Send announcement</Button>
            </div>
          </div>
        </Card>
        <div className="space-y-5">
          <Card title="Preview">
            <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
              <div className="text-[11px] tracking-wider text-(--color-gold-400) uppercase">{humanize(type)}</div>
              <div className="mt-1 font-semibold text-white">{title || "Your title"}</div>
              <div className="mt-1 text-sm whitespace-pre-line text-white/60">{body || "Your message appears here."}</div>
            </div>
          </Card>
          {sent.length > 0 && (
            <Card title="Sent this session">
              <ul className="space-y-2 text-sm">
                {sent.map((s) => (
                  <li key={s.result.announcementId} className="flex justify-between gap-2">
                    <span className="truncate text-white/75">{s.title} <span className="text-white/35">· {s.audience}</span></span>
                    <span className="shrink-0 text-white/50 tabular-nums">{s.result.recipientCount} sent</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
