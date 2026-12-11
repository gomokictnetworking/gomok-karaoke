"use client";

import type { AdminSongDTO, CrmCustomerDTO, DiagnosticsDTO, FeedbackSummaryDTO, PendingApprovalDTO, VenueEventDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, PageHeader, Skeleton } from "./ui";

function Tile({ label, value, hint, tone, onClick }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "warn" | "ok" | "bad"; onClick?: () => void }) {
  const color = tone === "warn" ? "text-amber-300" : tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-white";
  return (
    <button onClick={onClick} className="group rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-5 text-left transition-colors duration-150 hover:border-white/20 focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 focus-visible:outline-none">
      <div className="flex items-center justify-between text-[11px] font-medium tracking-wider text-white/40 uppercase">
        {label}
        <span className="text-white/20 transition-colors duration-150 group-hover:text-(--color-gold-400)">→</span>
      </div>
      <div className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-1.5 text-xs text-white/35">{hint}</div>}
    </button>
  );
}

const sk = <Skeleton className="h-8 w-16" />;

export default function OverviewTab({ user, navigate }: ScreenProps) {
  const pending = useLoad(() => api.get<{ pending: PendingApprovalDTO[] }>("/api/admin/pending-approvals").then((r) => r.pending));
  const feedback = useLoad(() => api.get<FeedbackSummaryDTO>("/api/admin/feedback/summary"));
  const songs = useLoad(() => api.get<{ songs: AdminSongDTO[] }>("/api/admin/songs?q=").then((r) => r.songs));
  const customers = useLoad(() => api.get<{ customers: CrmCustomerDTO[] }>("/api/admin/crm/customers?segment=ACTIVE_THIS_WEEK").then((r) => r.customers.length));
  const diag = useLoad(() => api.get<DiagnosticsDTO>("/api/admin/diagnostics"));
  const events = useLoad(() => api.get<{ events: VenueEventDTO[] }>("/api/admin/events").then((r) => r.events.filter((e) => new Date(e.endsAt ?? e.startsAt).getTime() >= Date.now()).slice(0, 4)));

  const activeSongs = songs.data?.filter((s) => !s.isArchived) ?? [];
  const noMedia = activeSongs.filter((s) => !s.hasVideo && !s.hasInstrumental).length;
  const healthy = diag.data ? diag.data.checks.database.ok && diag.data.checks.mediaRoot.ok : null;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div>
      <PageHeader title={greeting} description={`Signed in as ${user.email}. Here's what needs attention.`} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Awaiting approval" value={pending.data ? pending.data.length : pending.error ? "–" : sk} tone={pending.data?.length ? "warn" : undefined} hint="Song requests held for staff" onClick={() => navigate("approvals")} />
        <Tile
          label="New feedback"
          value={feedback.data ? feedback.data.newCount : feedback.error ? "–" : sk}
          tone={feedback.data?.privateComplaintOpenCount ? "bad" : feedback.data?.newCount ? "warn" : undefined}
          hint={feedback.data ? `${feedback.data.privateComplaintOpenCount} open private complaint${feedback.data.privateComplaintOpenCount === 1 ? "" : "s"}${feedback.data.averageRating != null ? ` · avg ${feedback.data.averageRating.toFixed(1)}★` : ""}` : undefined}
          onClick={() => navigate("feedback")}
        />
        <Tile label="Active songs" value={songs.data ? activeSongs.length : songs.error ? "–" : sk} hint={songs.data ? (noMedia ? `${noMedia} missing media` : "All have media") : undefined} tone={noMedia ? "warn" : undefined} onClick={() => navigate("songs")} />
        <Tile label="Customers this week" value={customers.data ?? (customers.error ? "–" : sk)} hint="Visited in the last 7 days" onClick={() => navigate("customers")} />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="System health" actions={<Button size="sm" onClick={() => navigate("diagnostics")}>Diagnostics</Button>}>
          {healthy === null ? <Skeleton className="h-16 w-full" /> : (
            <div className="flex items-center gap-4">
              <span className={`flex h-12 w-12 items-center justify-center rounded-full text-lg ${healthy ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>{healthy ? "✓" : "!"}</span>
              <div>
                <div className="font-medium text-white">{healthy ? "All systems healthy" : "A health check is failing"}</div>
                <div className="text-xs text-white/40">
                  Database {diag.data!.checks.database.latencyMs} ms · media storage {diag.data!.checks.mediaRoot.ok ? "OK" : "failing"} · {diag.data!.pairedDisplays ?? 0} paired display{diag.data!.pairedDisplays === 1 ? "" : "s"}
                </div>
              </div>
            </div>
          )}
        </Card>
        <Card title="Upcoming events" actions={<Button size="sm" onClick={() => navigate("events")}>All events</Button>}>
          {!events.data ? <Skeleton className="h-16 w-full" /> : events.data.length === 0 ? <p className="text-sm text-white/35">Nothing scheduled.</p> : (
            <ul className="space-y-2">
              {events.data.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-white/80">{e.title}</span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-white/40">{!e.isPublic && <Badge>Private</Badge>}{formatDateTime(e.startsAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
