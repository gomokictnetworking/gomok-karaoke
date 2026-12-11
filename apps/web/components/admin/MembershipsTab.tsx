"use client";

import { useState } from "react";
import type { BillingPeriod, MembershipTierDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { Badge, Button, ConfirmButton, Empty, Field, Input, LoadState, Modal, Notice, PageHeader, Select, Textarea, Toggle, useSaver, useToast } from "./ui";

type TierForm = { key: string; name: string; priceAmount: string; currency: string; billingPeriod: BillingPeriod; sortOrder: string; benefits: string; isActive: boolean };

const blank: TierForm = { key: "", name: "", priceAmount: "0", currency: "NGN", billingPeriod: "MONTHLY", sortOrder: "0", benefits: "{\n  \"priorityQueue\": true\n}", isActive: true };

function fmtPrice(t: MembershipTierDTO) {
  const amount = t.priceAmount === 0 ? "Free" : `${t.currency} ${t.priceAmount.toLocaleString()}`;
  return t.billingPeriod === "NONE" || t.priceAmount === 0 ? amount : `${amount} / ${t.billingPeriod === "MONTHLY" ? "month" : "year"}`;
}

export default function MembershipsTab({ canManage, navigate }: ScreenProps) {
  const tiers = useLoad(() => api.get<{ tiers: MembershipTierDTO[] }>(`/api/admin/membership-tiers?includeInactive=true`).then((r) => r.tiers));
  const [editing, setEditing] = useState<MembershipTierDTO | "new" | null>(null);
  const { run } = useSaver();

  return (
    <div>
      <PageHeader
        title="Membership tiers"
        description="Paid or free tiers customers can hold at this venue. Grant or cancel a customer's membership from their CRM profile."
        actions={canManage && <Button variant="primary" onClick={() => setEditing("new")}>+ New tier</Button>}
      />
      <LoadState state={tiers} rows={3}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No membership tiers" icon="♛">Create tiers such as PREMIUM or VIP. Tier keys PREMIUM and VIP feed the matching CRM segments.</Empty>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((t) => (
                <div key={t.id} className={`flex flex-col rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-5 ${t.isActive ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-lg font-semibold text-white">{t.name}</div>
                      <div className="font-mono text-xs text-white/40">{t.key}</div>
                    </div>
                    {t.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                  </div>
                  <div className="mt-3 text-2xl font-semibold text-(--color-gold-400) tabular-nums">{fmtPrice(t)}</div>
                  <ul className="mt-3 flex-1 space-y-1 text-xs text-white/55">
                    {Object.entries(t.benefits).length === 0 ? <li className="text-white/30">No benefits listed</li> : Object.entries(t.benefits).map(([k, v]) => (
                      <li key={k}><span className="text-white/75">{k}</span>: {typeof v === "object" ? JSON.stringify(v) : String(v)}</li>
                    ))}
                  </ul>
                  {canManage && (
                    <div className="mt-4 flex gap-2">
                      <Button size="sm" onClick={() => setEditing(t)}>Edit</Button>
                      <ConfirmButton small title={`Delete tier "${t.name}"?`} message="Deleting a tier can fail if customers hold it - deactivate it instead to stop new grants." confirmLabel="Delete tier" onConfirm={async () => {
                        const ok = await run(() => api.delete(`/api/admin/membership-tiers/${t.id}`), "Tier deleted");
                        if (ok) void tiers.reload();
                      }}>Delete</ConfirmButton>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        }
      </LoadState>
      <div className="mt-4">
        <Notice>
          Queue priority strength per tier is configured under <button className="text-(--color-gold-400) hover:underline" onClick={() => navigate("privileges")}>Queue privileges</button>. Payment is recorded manually (no payment gateway is connected).
        </Notice>
      </div>
      {editing && <TierModal tier={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void tiers.reload(); }} />}
    </div>
  );
}

function TierModal({ tier, onClose, onSaved }: { tier: MembershipTierDTO | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<TierForm>(
    tier
      ? { key: tier.key, name: tier.name, priceAmount: String(tier.priceAmount), currency: tier.currency, billingPeriod: tier.billingPeriod, sortOrder: String(tier.sortOrder), benefits: JSON.stringify(tier.benefits, null, 2), isActive: tier.isActive }
      : blank
  );
  const { busy, run } = useSaver();
  const toast = useToast();

  async function save() {
    if (!f.key.trim() || !f.name.trim()) return toast.error("Key and name are required");
    const price = Number(f.priceAmount);
    if (!Number.isFinite(price) || price < 0) return toast.error("Price must be 0 or more");
    const sortOrder = Number(f.sortOrder);
    if (!Number.isInteger(sortOrder)) return toast.error("Sort order must be a whole number");
    let benefits: Record<string, unknown>;
    try {
      const parsed = JSON.parse(f.benefits || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      benefits = parsed;
    } catch {
      return toast.error("Benefits must be a JSON object, e.g. {\"priorityQueue\": true}");
    }
    const body = { name: f.name.trim(), priceAmount: price, currency: f.currency.trim() || undefined, billingPeriod: f.billingPeriod, benefits, sortOrder };
    const ok = await run(
      () => (tier ? api.patch(`/api/admin/membership-tiers/${tier.id}`, { ...body, isActive: f.isActive }) : api.post("/api/admin/membership-tiers", { ...body, key: f.key.trim().toUpperCase() })),
      tier ? "Tier saved" : "Tier created"
    );
    if (ok) onSaved();
  }

  return (
    <Modal title={tier ? `Edit ${tier.name}` : "New membership tier"} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save tier</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Key" hint={tier ? "Keys can't be changed after creation." : "e.g. PREMIUM, VIP"}><Input disabled={!!tier} value={f.key} maxLength={40} onChange={(e) => setF({ ...f, key: e.target.value })} className="font-mono uppercase" /></Field>
        <Field label="Display name"><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Price"><Input type="number" min={0} step="0.01" value={f.priceAmount} onChange={(e) => setF({ ...f, priceAmount: e.target.value })} /></Field>
        <Field label="Currency"><Input value={f.currency} maxLength={10} onChange={(e) => setF({ ...f, currency: e.target.value })} /></Field>
        <Field label="Billing period">
          <Select value={f.billingPeriod} onChange={(e) => setF({ ...f, billingPeriod: e.target.value as BillingPeriod })}>
            <option value="NONE">One-off / none</option>
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
          </Select>
        </Field>
        <Field label="Sort order"><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></Field>
        <Field label="Benefits (JSON)" className="col-span-2" hint="Free-form benefits shown to customers; any JSON object.">
          <Textarea rows={5} value={f.benefits} onChange={(e) => setF({ ...f, benefits: e.target.value })} className="font-mono text-xs" spellCheck={false} />
        </Field>
        {tier && <div className="col-span-2"><Toggle checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} label="Active" description="Inactive tiers can't be granted." /></div>}
      </div>
    </Modal>
  );
}
