"use client";

import { useEffect, useState } from "react";
import type { CrmCustomerDTO, CustomerSegmentKey, EngagementLevel, LoyaltySummaryDTO, MembershipTierDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDate, formatDateTime, humanize, useLoad } from "@/lib/adminApi";
import { CUSTOMER_SEGMENTS } from "@/lib/adminSegments";
import { Badge, Button, Card, ConfirmButton, DataTable, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Stat, Toggle, num, useSaver, useToast } from "./ui";

const ENGAGEMENT_TONE: Record<EngagementLevel, "blue" | "green" | "gold" | "neutral"> = { NEW: "blue", ACTIVE: "green", REGULAR: "gold", INACTIVE: "neutral" };

export function customerLabel(c: Pick<CrmCustomerDTO, "name" | "email" | "phone">) {
  return c.name || c.email || c.phone || "Unnamed customer";
}

export default function CustomersTab({ canManage }: ScreenProps) {
  const initialSegment = typeof window !== "undefined" ? (new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("segment") as CustomerSegmentKey | null) : null;
  const [segment, setSegment] = useState<CustomerSegmentKey | "">(initialSegment ?? "");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const customers = useLoad(() => {
    const p = new URLSearchParams();
    if (segment) p.set("segment", segment);
    if (debounced) p.set("q", debounced);
    return api.get<{ customers: CrmCustomerDTO[] }>(`/api/admin/crm/customers?${p}`).then((r) => r.customers);
  }, [segment, debounced]);

  return (
    <div>
      <PageHeader title="Customers (CRM)" description="Everyone who has a relationship with this venue: visits, performances, membership, loyalty and engagement." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, phone or email…" className="max-w-sm" aria-label="Search customers" />
        <Select value={segment} onChange={(e) => setSegment(e.target.value as CustomerSegmentKey | "")} className="max-w-xs" aria-label="Segment">
          <option value="">All customers</option>
          {CUSTOMER_SEGMENTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
        {customers.data && <span className="text-xs text-white/35">{customers.data.length} customer{customers.data.length === 1 ? "" : "s"}</span>}
      </div>
      {customers.error && <div className="mb-3"><ErrorState message={customers.error} onRetry={customers.reload} /></div>}
      {!customers.data ? (
        !customers.error && <Loading />
      ) : (
        <DataTable
          head={["Customer", "Engagement", "Visits", "Songs", "Membership", "Loyalty pts", "Last visit", "Consent"]}
          numeric={[2, 3, 5]}
          empty={customers.data.length === 0 && <Empty title="No customers found" icon="☺">{segment || debounced ? "Nobody matches this segment/search." : "Customers appear once they sign in on the request page."}</Empty>}
        >
          {customers.data.map((c) => (
            <tr key={c.id} className="cursor-pointer" onClick={() => setOpenId(c.id)}>
              <td>
                <div className="font-medium text-white">{customerLabel(c)}</div>
                <div className="text-xs text-white/40">{[c.phone, c.email].filter(Boolean).join(" · ") || "-"}</div>
              </td>
              <td><Badge tone={ENGAGEMENT_TONE[c.engagementLevel]}>{humanize(c.engagementLevel)}</Badge>{c.status !== "ACTIVE" && <span className="ml-1"><Badge tone="red">{humanize(c.status)}</Badge></span>}</td>
              <td className={`${num} text-white/70`}>{c.visitCount}</td>
              <td className={`${num} text-white/70`}>{c.totalPerformances}</td>
              <td>{c.membership ? <Badge tone={c.membership.status === "ACTIVE" ? "gold" : "neutral"}>{c.membership.tierName}</Badge> : <span className="text-white/30">-</span>}</td>
              <td className={`${num} text-white/70`}>{c.loyaltyBalance}</td>
              <td className="text-white/50">{formatDate(c.lastVisitAt)}</td>
              <td>{c.marketingConsent ? <Badge tone="green">Yes</Badge> : <span className="text-white/30">No</span>}</td>
            </tr>
          ))}
        </DataTable>
      )}
      {openId && <CustomerDetail id={openId} canManage={canManage} onClose={() => setOpenId(null)} onChanged={() => customers.reload()} />}
    </div>
  );
}

function CustomerDetail({ id, canManage, onClose, onChanged }: { id: string; canManage: boolean; onClose: () => void; onChanged: () => void }) {
  const detail = useLoad(() => api.get<CrmCustomerDTO>(`/api/admin/crm/customers/${id}`), [id]);
  const tiers = useLoad(() => (canManage ? api.get<{ tiers: MembershipTierDTO[] }>("/api/admin/membership-tiers").then((r) => r.tiers) : Promise.resolve([])), [canManage]);
  const { busy, run } = useSaver();
  const toast = useToast();
  const [grant, setGrant] = useState({ tierId: "", periodEnd: "", paymentReference: "" });
  const [adjust, setAdjust] = useState({ amount: "", reason: "" });

  const refresh = () => {
    void detail.reload();
    onChanged();
  };

  async function setConsent(consent: boolean) {
    const ok = await run(() => api.patch(`/api/admin/crm/customers/${id}/marketing-consent`, { consent }), consent ? "Marketing consent recorded" : "Marketing consent withdrawn");
    if (ok) refresh();
  }

  async function grantMembership() {
    if (!grant.tierId) return toast.error("Choose a tier");
    const ok = await run(
      () => api.post("/api/admin/memberships/grant", { customerId: id, tierId: grant.tierId, periodEnd: grant.periodEnd ? new Date(grant.periodEnd).toISOString() : null, paymentProvider: "MANUAL", paymentReference: grant.paymentReference.trim() || null }),
      "Membership granted"
    );
    if (ok) {
      setGrant({ tierId: "", periodEnd: "", paymentReference: "" });
      refresh();
    }
  }

  async function adjustPoints() {
    const amount = Number(adjust.amount);
    if (!Number.isInteger(amount) || amount === 0) return toast.error("Enter a whole, non-zero number of points (negative to deduct)");
    if (!adjust.reason.trim()) return toast.error("A reason is required for the audit trail");
    const ok = await run(async () => {
      const s = await api.post<LoyaltySummaryDTO>("/api/admin/loyalty/adjust", { customerId: id, amount, reason: adjust.reason.trim() });
      toast.success(`Balance is now ${s.balance} points`);
    });
    if (ok) {
      setAdjust({ amount: "", reason: "" });
      refresh();
    }
  }

  const c = detail.data;
  return (
    <Modal title={c ? customerLabel(c) : "Customer"} onClose={onClose} wide>
      {detail.error && !c ? <ErrorState message={detail.error} onRetry={detail.reload} /> : !c ? <Loading rows={4} /> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-white/55">
            <Badge tone={ENGAGEMENT_TONE[c.engagementLevel]}>{humanize(c.engagementLevel)}</Badge>
            <Badge tone={c.status === "ACTIVE" ? "green" : "red"}>{humanize(c.status)}</Badge>
            <span>{[c.phone, c.email, c.dateOfBirth && `Birthday ${c.dateOfBirth}`].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Visits" value={c.visitCount} hint={`First ${formatDate(c.firstVisitAt)}`} />
            <Stat label="Performances" value={c.totalPerformances} />
            <Stat label="Loyalty points" value={c.loyaltyBalance} tone="gold" />
            <Stat label="Referrals" value={c.referralCount} hint={`${c.feedbackCount} feedback entr${c.feedbackCount === 1 ? "y" : "ies"}`} />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card title="Favorite artists">
              {c.favoriteArtists.length ? <ul className="space-y-1 text-sm">{c.favoriteArtists.map((a) => <li key={a.artist} className="flex justify-between"><span className="text-white/75">{a.artist}</span><span className="text-white/40 tabular-nums">{a.count}</span></li>)}</ul> : <p className="text-xs text-white/35">No performances yet.</p>}
            </Card>
            <Card title="Favorite genres">
              {c.favoriteGenres.length ? <ul className="space-y-1 text-sm">{c.favoriteGenres.map((g) => <li key={g.genre} className="flex justify-between"><span className="text-white/75">{g.genre}</span><span className="text-white/40 tabular-nums">{g.count}</span></li>)}</ul> : <p className="text-xs text-white/35">No performances yet.</p>}
            </Card>
          </div>
          <Card title="Marketing consent" description="Promotional announcements only reach customers who opted in.">
            <Toggle disabled={!canManage || busy} checked={c.marketingConsent} onChange={setConsent} label={c.marketingConsent ? "Opted in to marketing" : "Not opted in"} description={`Last visit ${formatDateTime(c.lastVisitAt)}`} />
          </Card>
          <Card
            title="Membership"
            description={c.membership ? `Current: ${c.membership.tierName} (${humanize(c.membership.status)})` : "No membership."}
            actions={canManage && c.membership?.status === "ACTIVE" && (
              <ConfirmButton small title="Cancel this membership?" message="The membership is canceled immediately and auto-renew is turned off." confirmLabel="Cancel membership" onConfirm={async () => {
                const ok = await run(() => api.post(`/api/admin/memberships/${id}/cancel`), "Membership canceled");
                if (ok) refresh();
              }}>Cancel membership</ConfirmButton>
            )}
          >
            {canManage && (
              tiers.data && tiers.data.length === 0 ? <p className="text-xs text-white/40">Create a membership tier first to grant one.</p> : (
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-4">
                  <Field label="Grant tier">
                    <Select value={grant.tierId} onChange={(e) => setGrant({ ...grant, tierId: e.target.value })}>
                      <option value="">Choose…</option>
                      {(tiers.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Ends (optional)"><Input type="date" value={grant.periodEnd} onChange={(e) => setGrant({ ...grant, periodEnd: e.target.value })} /></Field>
                  <Field label="Payment reference"><Input value={grant.paymentReference} onChange={(e) => setGrant({ ...grant, paymentReference: e.target.value })} placeholder="Receipt #" /></Field>
                  <Button variant="primary" busy={busy} onClick={grantMembership}>{c.membership?.status === "ACTIVE" ? "Replace membership" : "Grant membership"}</Button>
                </div>
              )
            )}
          </Card>
          {canManage && (
            <Card title="Adjust loyalty points" description="Manual credit or deduction, recorded in the audit log.">
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[140px_1fr_auto]">
                <Field label="Points (+/-)"><Input type="number" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} placeholder="50" /></Field>
                <Field label="Reason"><Input value={adjust.reason} maxLength={300} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} placeholder="Goodwill for a technical issue" /></Field>
                <Button variant="primary" busy={busy} onClick={adjustPoints}>Apply</Button>
              </div>
            </Card>
          )}
        </div>
      )}
    </Modal>
  );
}
