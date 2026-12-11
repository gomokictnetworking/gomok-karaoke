"use client";

import { useEffect, useState } from "react";
import type { LoyaltyRewardDTO, LoyaltyRulesDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { Button, Card, Empty, Field, Input, LoadState, Notice, PageHeader, useSaver, useToast } from "./ui";

const EARN_HINTS: Record<string, string> = {
  VISIT: "Each visit / check-in",
  PERFORMANCE: "Each completed performance",
  REFERRAL: "A referred friend joins",
  MEMBERSHIP: "Starting a membership",
};

type EarnRow = { key: string; points: string };
type RewardRow = { key: string; label: string; cost: string; description: string };

export default function LoyaltyTab({ canManage, navigate }: ScreenProps) {
  const rules = useLoad(() => api.get<LoyaltyRulesDTO>("/api/admin/loyalty-rules"));
  const [earn, setEarn] = useState<EarnRow[]>([]);
  const [catalog, setCatalog] = useState<RewardRow[]>([]);
  const { busy, run } = useSaver();
  const toast = useToast();

  useEffect(() => {
    if (!rules.data) return;
    setEarn(Object.entries(rules.data.earnRules).map(([key, points]) => ({ key, points: String(points) })));
    setCatalog(rules.data.redemptionCatalog.map((r) => ({ key: r.key, label: r.label, cost: String(r.cost), description: r.description ?? "" })));
  }, [rules.data]);

  async function save() {
    const earnRules: Record<string, number> = {};
    for (const r of earn) {
      const key = r.key.trim().toUpperCase();
      if (!key) return toast.error("Every earn rule needs an activity key");
      const n = Number(r.points);
      if (!Number.isFinite(n)) return toast.error(`Points for ${key} must be a number`);
      earnRules[key] = n;
    }
    const redemptionCatalog: LoyaltyRewardDTO[] = [];
    const seen = new Set<string>();
    for (const r of catalog) {
      const key = r.key.trim().toUpperCase();
      if (!key || !r.label.trim()) return toast.error("Every reward needs a key and a label");
      if (seen.has(key)) return toast.error(`Duplicate reward key ${key}`);
      seen.add(key);
      const cost = Number(r.cost);
      if (!Number.isFinite(cost) || cost <= 0) return toast.error(`Cost for ${key} must be a positive number`);
      redemptionCatalog.push({ key, label: r.label.trim(), cost, ...(r.description.trim() ? { description: r.description.trim() } : {}) });
    }
    await run(async () => {
      rules.setData(await api.patch<LoyaltyRulesDTO>("/api/admin/loyalty-rules", { earnRules, redemptionCatalog }));
    }, "Loyalty rules saved");
  }

  const d = !canManage;
  return (
    <div>
      <PageHeader
        title="Loyalty & rewards"
        description="Points customers earn for activity, and the rewards they can redeem them for."
        actions={canManage && <Button variant="primary" busy={busy} disabled={!rules.data} onClick={save}>Save loyalty rules</Button>}
      />
      <LoadState state={rules} rows={4}>
        {() => (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[2fr_3fr]">
            <Card title="Earn rules" description="Points per activity." actions={canManage && <Button size="sm" onClick={() => setEarn([...earn, { key: "", points: "0" }])}>+ Add rule</Button>}>
              {earn.length === 0 ? <Empty title="No earn rules">Customers won't earn points.</Empty> : (
                <div className="space-y-2">
                  {earn.map((r, i) => (
                    <div key={i} className="grid grid-cols-[1fr_100px_auto] items-center gap-2">
                      <div>
                        <Input disabled={d} value={r.key} aria-label="Activity key" onChange={(e) => setEarn(earn.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} className="font-mono uppercase" />
                        {EARN_HINTS[r.key.toUpperCase()] && <span className="mt-0.5 block text-[11px] text-white/30">{EARN_HINTS[r.key.toUpperCase()]}</span>}
                      </div>
                      <Input disabled={d} type="number" value={r.points} aria-label="Points" onChange={(e) => setEarn(earn.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))} className="text-right tabular-nums" />
                      {canManage ? <Button size="sm" variant="ghost" aria-label="Remove rule" onClick={() => setEarn(earn.filter((_, j) => j !== i))}>✕</Button> : <span />}
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card title="Redemption catalog" description="What points can buy. Redemptions are handled at the bar/operator." actions={canManage && <Button size="sm" onClick={() => setCatalog([...catalog, { key: "", label: "", cost: "100", description: "" }])}>+ Add reward</Button>}>
              {catalog.length === 0 ? <Empty title="No rewards yet" icon="★">Add rewards like a free drink or a skip-the-line pass.</Empty> : (
                <div className="space-y-3">
                  {catalog.map((r, i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 sm:grid-cols-[120px_1fr_100px_auto]">
                      <Field label="Key"><Input disabled={d} value={r.key} onChange={(e) => setCatalog(catalog.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} className="font-mono uppercase" /></Field>
                      <Field label="Label"><Input disabled={d} value={r.label} onChange={(e) => setCatalog(catalog.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></Field>
                      <Field label="Cost (pts)"><Input disabled={d} type="number" min={1} value={r.cost} onChange={(e) => setCatalog(catalog.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} className="text-right tabular-nums" /></Field>
                      {canManage ? <Button size="sm" variant="ghost" className="self-end" aria-label="Remove reward" onClick={() => setCatalog(catalog.filter((_, j) => j !== i))}>✕</Button> : <span />}
                      <Field label="Description (optional)" className="col-span-2 sm:col-span-4"><Input disabled={d} value={r.description} onChange={(e) => setCatalog(catalog.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} /></Field>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </LoadState>
      <div className="mt-4">
        <Notice>To credit or deduct points for one customer, open them in <button className="text-(--color-gold-400) hover:underline" onClick={() => navigate("customers")}>CRM</button>.</Notice>
      </div>
    </div>
  );
}
