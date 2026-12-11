"use client";

import { useEffect, useState } from "react";
import type { DiagnosticsCheckDTO, DiagnosticsDTO, DiagnosticsLogsDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, Empty, Field, Input, LoadState, PageHeader, Select, Stat, Tabs, Toggle } from "./ui";

function uptime(s: number) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}

function Check({ name, c }: { name: string; c: DiagnosticsCheckDTO }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <span className={`h-2 w-2 rounded-full ${c.ok ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400/60" : "bg-rose-400"}`} />
          {name}
        </div>
        {c.error && <p className="mt-1 text-xs text-rose-300">{c.error}</p>}
      </div>
      <div className="text-right">
        {c.ok ? <Badge tone="green">Healthy</Badge> : <Badge tone="red">Failing</Badge>}
        <div className="mt-1 text-[11px] text-white/35 tabular-nums">{c.latencyMs} ms</div>
      </div>
    </div>
  );
}

export default function DiagnosticsTab(_props: ScreenProps) {
  const [tab, setTab] = useState<"health" | "logs" | "fleet">("health");
  const diag = useLoad(() => api.get<DiagnosticsDTO>("/api/admin/diagnostics"));
  return (
    <div>
      <PageHeader title="Diagnostics" description="Server health, recent logs and fleet check-in status for this venue install." actions={<Button onClick={diag.reload} busy={diag.loading && !!diag.data}>Re-run checks</Button>} />
      <Tabs tabs={[{ key: "health", label: "Health" }, { key: "logs", label: "Logs" }, { key: "fleet", label: "Fleet check-in" }] as const} value={tab} onChange={setTab} />
      {tab === "health" && (
        <LoadState state={diag} rows={4}>
          {(d) => (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Uptime" value={uptime(d.uptimeSeconds)} />
                <Stat label="Memory (RSS)" value={`${Math.round(d.memory.rssBytes / 1_048_576)} MB`} />
                <Stat label="Paired displays" value={d.pairedDisplays ?? "–"} />
                <Stat label="Node.js" value={<span className="text-xl">{d.nodeVersion}</span>} />
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Check name="Database" c={d.checks.database} />
                <Check name="Media storage (read/write)" c={d.checks.mediaRoot} />
              </div>
              <Card title="Paths">
                <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                  <div><dt className="text-xs text-white/40">Media root</dt><dd className="font-mono text-xs break-all text-white/75">{d.mediaRoot}</dd></div>
                  <div><dt className="text-xs text-white/40">Logs root</dt><dd className="font-mono text-xs break-all text-white/75">{d.logsRoot}</dd></div>
                </dl>
              </Card>
              <p className="text-xs text-white/30">Checked {formatDateTime(d.time)}</p>
            </div>
          )}
        </LoadState>
      )}
      {tab === "logs" && <LogsPanel />}
      {tab === "fleet" && (
        <LoadState state={diag} rows={3}>
          {(d) => {
            const f = d.fleet;
            return (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Stat label="Fleet check-in" value={f.enabled ? "Enabled" : "Disabled"} tone={f.enabled ? "ok" : undefined} />
                  <Stat label="Subscription" value={<span className="text-xl">{f.subscriptionTier ?? "–"}</span>} hint={f.subscriptionStatus ?? undefined} />
                  <Stat label="Last success" value={<span className="text-base">{formatDateTime(f.lastSuccessAt)}</span>} />
                  <Stat label="Trial ends" value={<span className="text-base">{formatDateTime(f.trialEndsAt)}</span>} />
                </div>
                <Card title="Details" description="Read-only. Fleet check-in is opt-in and never blocks the venue - the install works fully offline.">
                  <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                    <div><dt className="text-xs text-white/40">Fleet API URL</dt><dd className="font-mono text-xs text-white/75">{f.fleetApiUrl ?? "Not configured (FLEET_API_URL unset)"}</dd></div>
                    <div><dt className="text-xs text-white/40">Last attempt</dt><dd className="text-white/75">{formatDateTime(f.lastAttemptAt)}</dd></div>
                    <div className="md:col-span-2"><dt className="text-xs text-white/40">Last error</dt><dd className={f.lastError ? "text-rose-300" : "text-white/40"}>{f.lastError ?? "None"}</dd></div>
                  </dl>
                </Card>
              </div>
            );
          }}
        </LoadState>
      )}
    </div>
  );
}

interface ParsedLine { raw: string; time?: string; level?: string; message?: string; meta?: unknown }

function parse(line: string): ParsedLine {
  try {
    const j = JSON.parse(line);
    if (j && typeof j === "object") return { raw: line, time: j.time, level: j.level, message: j.message, meta: j.meta };
  } catch {
    /* plain text line */
  }
  return { raw: line };
}

const LEVEL_TONE: Record<string, string> = { error: "text-rose-300", warn: "text-amber-300", info: "text-sky-300", debug: "text-white/40" };

function LogsPanel() {
  const [lines, setLines] = useState("200");
  const [level, setLevel] = useState("");
  const [q, setQ] = useState("");
  const [auto, setAuto] = useState(false);
  const logs = useLoad(() => api.get<DiagnosticsLogsDTO>(`/api/admin/diagnostics/logs?lines=${lines}`), [lines]);
  const reload = logs.reload;

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => void reload(), 5000);
    return () => clearInterval(t);
  }, [auto, reload]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Lines" className="w-28">
          <Select value={lines} onChange={(e) => setLines(e.target.value)}>
            {["100", "200", "500", "1000"].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Field>
        <Field label="Level" className="w-32">
          <Select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">All</option>
            <option value="error">Error</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
          </Select>
        </Field>
        <Field label="Search" className="w-64"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter text…" /></Field>
        <div className="pb-2"><Toggle checked={auto} onChange={setAuto} label="Auto-refresh (5s)" /></div>
        <Button onClick={logs.reload}>Refresh</Button>
      </div>
      <LoadState state={logs} rows={8}>
        {(l) => {
          const parsed = l.lines.map(parse).reverse().filter((p) => (!level || p.level === level) && (!q || p.raw.toLowerCase().includes(q.toLowerCase())));
          return !l.file ? <Empty title="No log file yet" icon="≡">The server hasn&apos;t written a log file for today.</Empty> : (
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/40">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-white/40">
                <span className="font-mono">{l.file}</span>
                <span>{parsed.length} of {l.lines.length} lines · newest first</span>
              </div>
              <div className="max-h-[60vh] overflow-auto p-2 font-mono text-[11px] leading-relaxed">
                {parsed.length === 0 ? <p className="p-4 text-white/35">No lines match.</p> : parsed.map((p, i) => (
                  <div key={i} className="flex gap-3 rounded px-2 py-0.5 hover:bg-white/[0.03]">
                    {p.time && <span className="shrink-0 text-white/30">{new Date(p.time).toLocaleTimeString()}</span>}
                    {p.level && <span className={`w-10 shrink-0 uppercase ${LEVEL_TONE[p.level] ?? "text-white/50"}`}>{p.level}</span>}
                    <span className="break-all text-white/75">
                      {p.message ?? p.raw}
                      {p.meta != null && <span className="text-white/35"> {JSON.stringify(p.meta)}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        }}
      </LoadState>
    </div>
  );
}
