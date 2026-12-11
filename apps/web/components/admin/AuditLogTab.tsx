"use client";

import { useState } from "react";
import type { AuditLogEntryDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, humanize, useLoad } from "@/lib/adminApi";
import { Badge, Button, DataTable, Empty, Input, LoadState, PageHeader, Select } from "./ui";

export default function AuditLogTab(_props: ScreenProps) {
  const log = useLoad(() => api.get<{ entries: AuditLogEntryDTO[] }>("/api/admin/audit-log").then((r) => r.entries));
  const [action, setAction] = useState("");
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const actions = Array.from(new Set((log.data ?? []).map((e) => e.action))).sort();
  const filtered = (log.data ?? []).filter(
    (e) => (!action || e.action === action) && (!q || JSON.stringify(e).toLowerCase().includes(q.toLowerCase()))
  );

  return (
    <div>
      <PageHeader title="Audit log" description="Sensitive back-office changes: rules, memberships, loyalty adjustments, approvals and consent changes. Latest 200 entries." actions={<Button onClick={log.reload}>Refresh</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={action} onChange={(e) => setAction(e.target.value)} className="max-w-xs" aria-label="Action filter">
          <option value="">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{humanize(a)}</option>)}
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search details…" className="max-w-xs" aria-label="Search audit log" />
      </div>
      <LoadState state={log}>
        {() =>
          filtered.length === 0 ? <Empty title="No audit entries" icon="≡">{action || q ? "Nothing matches these filters." : "Changes made in the back office are recorded here."}</Empty> : (
            <DataTable head={["When", "Who", "Action", "Target", "Details"]}>
              {filtered.map((e) => {
                const meta = Object.keys(e.metadata ?? {}).length ? JSON.stringify(e.metadata, null, 2) : null;
                return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap text-white/50">{formatDateTime(e.createdAt)}</td>
                    <td className="text-white/80">{e.userDisplayName ?? "System"}</td>
                    <td><Badge tone="gold">{humanize(e.action)}</Badge></td>
                    <td className="text-xs text-white/45">{e.entityType ? `${humanize(e.entityType)}${e.entityId ? ` · ${e.entityId.slice(0, 8)}…` : ""}` : "-"}</td>
                    <td className="max-w-md">
                      {meta ? (
                        expanded === e.id ? (
                          <pre className="cursor-pointer overflow-x-auto rounded-lg bg-black/30 p-2 text-[11px] text-white/60" onClick={() => setExpanded(null)}>{meta}</pre>
                        ) : (
                          <button className="max-w-md truncate text-left font-mono text-[11px] text-white/45 hover:text-white/80" onClick={() => setExpanded(e.id)}>{JSON.stringify(e.metadata)}</button>
                        )
                      ) : <span className="text-white/25">-</span>}
                    </td>
                  </tr>
                );
              })}
            </DataTable>
          )
        }
      </LoadState>
    </div>
  );
}
