"use client";

import type { CrmCustomerDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { CUSTOMER_SEGMENTS } from "@/lib/adminSegments";
import { Button, LoadState, PageHeader, Skeleton } from "./ui";

export default function SegmentsTab({ canManage, navigate }: ScreenProps) {
  const counts = useLoad(async () => {
    const [all, ...per] = await Promise.all([
      api.get<{ customers: CrmCustomerDTO[] }>("/api/admin/crm/customers").then((r) => r.customers.length),
      ...CUSTOMER_SEGMENTS.map((s) => api.get<{ customers: CrmCustomerDTO[] }>(`/api/admin/crm/customers?segment=${s.key}`).then((r) => r.customers.length)),
    ]);
    return { all, per: Object.fromEntries(CUSTOMER_SEGMENTS.map((s, i) => [s.key, per[i]])) as Record<string, number> };
  });

  return (
    <div>
      <PageHeader
        title="Customer segments"
        description="Built-in audiences, computed live from visits, performances, memberships and referrals. Use them to filter the CRM or target an announcement."
        actions={<Button onClick={counts.reload}>Refresh counts</Button>}
      />
      <LoadState state={counts} rows={3}>
        {(c) => (
          <>
            <p className="mb-4 text-sm text-white/45">
              <span className="font-semibold text-white tabular-nums">{c.all}</span> customer{c.all === 1 ? "" : "s"} in total
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {CUSTOMER_SEGMENTS.map((s) => {
                const n = c.per[s.key];
                const pct = c.all ? Math.round((n / c.all) * 100) : 0;
                return (
                  <div key={s.key} className="flex flex-col rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-5 transition-colors duration-150 hover:border-white/20">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-medium text-white">{s.label}</div>
                        <div className="mt-1 text-xs leading-relaxed text-white/40">{s.description}</div>
                      </div>
                      <div className="text-3xl font-semibold text-white tabular-nums">{n ?? <Skeleton className="h-8 w-10" />}</div>
                    </div>
                    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-(--color-gold-500)/80 transition-all duration-200" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 text-[11px] text-white/30 tabular-nums">{pct}% of customers</div>
                    <div className="mt-auto flex gap-2 pt-4">
                      <Button size="sm" onClick={() => navigate(`customers?segment=${s.key}`)}>View customers</Button>
                      {canManage && <Button size="sm" onClick={() => navigate(`announcements?segment=${s.key}`)}>Announce to segment</Button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </LoadState>
    </div>
  );
}
