"use client";

import { useEffect, useState } from "react";
import type { MemberQueueRulesDTO, MembershipTierDTO, PriorityUsageDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, DataTable, Empty, Field, Input, LoadState, PageHeader, Toggle, useSaver, useToast } from "./ui";

type NumKey = "maxPriorityUsesPerNight" | "maxPriorityUsesPerMonth" | "cooldownMinutes";

export default function QueuePrivilegesTab({ canManage }: ScreenProps) {
  const rules = useLoad(() => api.get<MemberQueueRulesDTO>("/api/admin/queue-privilege-rules"));
  const tiers = useLoad(() => api.get<{ tiers: MembershipTierDTO[] }>("/api/admin/membership-tiers?includeInactive=true").then((r) => r.tiers));
  const usage = useLoad(() => api.get<{ usage: PriorityUsageDTO[] }>("/api/admin/queue-privilege-usage").then((r) => r.usage));
  const [form, setForm] = useState<MemberQueueRulesDTO | null>(null);
  const [nums, setNums] = useState<Record<NumKey, string>>({ maxPriorityUsesPerNight: "", maxPriorityUsesPerMonth: "", cooldownMinutes: "" });
  const { busy, run } = useSaver();
  const toast = useToast();

  useEffect(() => {
    if (!rules.data) return;
    setForm(rules.data);
    setNums({
      maxPriorityUsesPerNight: rules.data.maxPriorityUsesPerNight?.toString() ?? "",
      maxPriorityUsesPerMonth: rules.data.maxPriorityUsesPerMonth?.toString() ?? "",
      cooldownMinutes: rules.data.cooldownMinutes?.toString() ?? "",
    });
  }, [rules.data]);

  async function save() {
    if (!form) return;
    const parsed: Partial<Record<NumKey, number | null>> = {};
    for (const k of Object.keys(nums) as NumKey[]) {
      if (nums[k] === "") parsed[k] = null;
      else {
        const n = Number(nums[k]);
        if (!Number.isInteger(n) || n < 0) return toast.error("Limits must be whole numbers ≥ 0 (leave blank for no limit)");
        parsed[k] = n;
      }
    }
    if (form.disabledDuringPeak && (!form.peakStartTime || !form.peakEndTime)) return toast.error("Set both peak start and end times");
    await run(async () => {
      const saved = await api.patch<MemberQueueRulesDTO>("/api/admin/queue-privilege-rules", { ...form, ...parsed });
      rules.setData(saved);
    }, "Queue privilege rules saved");
  }

  const d = !canManage;
  const set = <K extends keyof MemberQueueRulesDTO>(k: K, v: MemberQueueRulesDTO[K]) => form && setForm({ ...form, [k]: v });

  return (
    <div>
      <PageHeader
        title="Member queue privileges"
        description="How much priority members get in the queue, and the limits that keep it fair for everyone else."
        actions={canManage && <Button variant="primary" busy={busy} disabled={!form} onClick={save}>Save rules</Button>}
      />
      <LoadState state={rules} rows={4}>
        {() =>
          form && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <Card title="Fairness rules">
                <div className="space-y-4">
                  <Toggle disabled={d} checked={form.preserveRotationPosition} onChange={(v) => set("preserveRotationPosition", v)} label="Preserve rotation position" description="Members jump ahead without resetting their place in fair rotation." />
                  <Toggle disabled={d} checked={form.onePriorityUsePerCycle} onChange={(v) => set("onePriorityUsePerCycle", v)} label="One priority use per rotation cycle" />
                  <Toggle disabled={d} checked={form.noBackToBack} onChange={(v) => set("noBackToBack", v)} label="No back-to-back priority singers" />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Max uses / night" hint="Blank = unlimited"><Input disabled={d} type="number" min={0} value={nums.maxPriorityUsesPerNight} onChange={(e) => setNums({ ...nums, maxPriorityUsesPerNight: e.target.value })} /></Field>
                    <Field label="Max uses / month" hint="Blank = unlimited"><Input disabled={d} type="number" min={0} value={nums.maxPriorityUsesPerMonth} onChange={(e) => setNums({ ...nums, maxPriorityUsesPerMonth: e.target.value })} /></Field>
                    <Field label="Cooldown (minutes)" hint="Blank = none"><Input disabled={d} type="number" min={0} value={nums.cooldownMinutes} onChange={(e) => setNums({ ...nums, cooldownMinutes: e.target.value })} /></Field>
                  </div>
                </div>
              </Card>
              <Card title="Peak hours">
                <div className="space-y-4">
                  <Toggle disabled={d} checked={form.disabledDuringPeak} onChange={(v) => set("disabledDuringPeak", v)} label="Disable priority during peak hours" description="Windows can cross midnight, e.g. 22:00-02:00 (venue server time)." />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Peak starts"><Input disabled={d || !form.disabledDuringPeak} type="time" value={form.peakStartTime ?? ""} onChange={(e) => set("peakStartTime", e.target.value || null)} /></Field>
                    <Field label="Peak ends"><Input disabled={d || !form.disabledDuringPeak} type="time" value={form.peakEndTime ?? ""} onChange={(e) => set("peakEndTime", e.target.value || null)} /></Field>
                  </div>
                </div>
              </Card>
              <Card title="Priority strength by tier" description="Higher numbers move further up the queue. 0 = no priority." className="xl:col-span-2">
                {!tiers.data ? (
                  <p className="text-xs text-white/40">Loading tiers…</p>
                ) : tiers.data.length === 0 ? (
                  <p className="text-xs text-white/40">No membership tiers exist yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {tiers.data.map((t) => (
                      <Field key={t.id} label={`${t.name} (${t.key})`}>
                        <Input disabled={d} type="number" min={0} value={form.tierStrength[t.key] ?? 0} onChange={(e) => set("tierStrength", { ...form.tierStrength, [t.key]: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
                      </Field>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )
        }
      </LoadState>
      <h3 className="mt-8 mb-3 text-sm font-semibold text-white">Recent priority uses</h3>
      <LoadState state={usage}>
        {(list) =>
          list.length === 0 ? <Empty title="No priority uses yet" icon="⇡" /> : (
            <DataTable head={["When", "Customer", "Tier", "Singer", "Song"]}>
              {list.map((u) => (
                <tr key={u.id}>
                  <td className="text-white/50">{formatDateTime(u.usedAt)}</td>
                  <td className="text-white">{u.customerName ?? "-"}</td>
                  <td><Badge tone="gold">{u.tierKey}</Badge></td>
                  <td className="text-white/70">{u.singerName}</td>
                  <td className="text-white/70">{u.songTitle}</td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
    </div>
  );
}
