"use client";

import { useState } from "react";
import type { LoyaltyRewardDTO, LoyaltySummaryDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Empty, ErrorBox, Notice, SectionTitle, SkeletonList, cardClass, focusRing } from "@/components/customer/ui";
import { IconClose, IconGift } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, formatDate, useApiData } from "@/lib/customerApi";

export default function RewardsPage() {
  return <AccountShell title="Rewards">{() => <Rewards />}</AccountShell>;
}

function Rewards() {
  const { data, error, reload } = useApiData<LoyaltySummaryDTO>("/api/customer/loyalty");
  const [confirming, setConfirming] = useState<LoyaltyRewardDTO | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemed, setRedeemed] = useState<LoyaltyRewardDTO | null>(null);

  async function redeem(reward: LoyaltyRewardDTO) {
    setRedeeming(true);
    setRedeemError(null);
    try {
      await api.post("/api/customer/loyalty/redeem", { rewardKey: reward.key });
      setRedeemed(reward);
      setConfirming(null);
      reload();
    } catch (err) {
      setRedeemError(errorMessage(err));
    } finally {
      setRedeeming(false);
    }
  }

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonList rows={3} label="Loading rewards" />;

  return (
    <div className="space-y-6">
      <section className={`${cardClass} relative overflow-hidden p-6 text-center`}>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-48 rounded-full bg-(--color-gold-500)/15 blur-3xl" />
        <p className="text-[11px] uppercase tracking-[0.16em] text-white/45">Your balance</p>
        <p className="mt-1 text-5xl font-semibold tracking-tight text-(--color-gold-400)">{data.balance.toLocaleString()}</p>
        <p className="mt-1 text-sm text-white/45">points</p>
      </section>

      {redeemed && (
        <Notice>
          Redeemed <strong className="font-medium">{redeemed.label}</strong>. Show this screen to a staff member to collect it.
        </Notice>
      )}

      <section>
        <SectionTitle>Rewards</SectionTitle>
        {data.redemptionCatalog.length === 0 ? (
          <Empty icon={<IconGift />} title="No rewards available yet">
            This venue hasn&apos;t set up rewards yet. Points you earn here will keep adding up.
          </Empty>
        ) : (
          <ul className="space-y-2">
            {data.redemptionCatalog.map((r) => {
              const affordable = data.balance >= r.cost;
              return (
                <li key={r.key} className={`${cardClass} flex items-center gap-3 p-4`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400)">
                    <IconGift className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-white">{r.label}</div>
                    {r.description && <div className="text-sm text-white/45">{r.description}</div>}
                    <div className="mt-0.5 text-xs text-white/35">{r.cost.toLocaleString()} points</div>
                  </div>
                  <button
                    onClick={() => {
                      setRedeemError(null);
                      setConfirming(r);
                    }}
                    disabled={!affordable}
                    className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition duration-150 active:scale-95 disabled:cursor-not-allowed ${focusRing} ${
                      affordable
                        ? "bg-(--color-gold-500) text-black hover:bg-(--color-gold-400)"
                        : "border border-white/10 text-white/30"
                    }`}
                  >
                    {affordable ? "Redeem" : `${(r.cost - data.balance).toLocaleString()} to go`}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle>Activity</SectionTitle>
        {data.recentTransactions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">No points activity yet.</p>
        ) : (
          <ul className={`${cardClass} divide-y divide-white/[0.06] px-4`}>
            {data.recentTransactions.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-white/85">{t.reason}</div>
                  <div className="text-xs text-white/35">{formatDate(t.createdAt)}</div>
                </div>
                <span className={`shrink-0 text-sm font-medium tabular-nums ${t.amount >= 0 ? "text-emerald-300" : "text-white/60"}`}>
                  {t.amount >= 0 ? "+" : ""}
                  {t.amount.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirming && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/70 backdrop-blur-sm" onClick={() => !redeeming && setConfirming(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="redeem-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-[28px] border border-b-0 border-white/10 bg-(--color-ink-900) px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="redeem-title" className="text-xl font-semibold tracking-tight text-white">
                  Redeem {confirming.label}?
                </h2>
                <p className="mt-1 text-sm text-white/45">
                  {confirming.cost.toLocaleString()} points will be deducted. You&apos;ll have{" "}
                  {(data.balance - confirming.cost).toLocaleString()} left.
                </p>
              </div>
              <button
                onClick={() => setConfirming(null)}
                aria-label="Close"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/60 ${focusRing}`}
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
            {redeemError && <p role="alert" className="mb-3 text-sm text-rose-300">{redeemError}</p>}
            <button
              onClick={() => redeem(confirming)}
              disabled={redeeming}
              className={`w-full rounded-2xl bg-(--color-gold-500) py-4 font-semibold text-black transition duration-150 hover:bg-(--color-gold-400) active:scale-[0.98] disabled:opacity-40 ${focusRing}`}
            >
              {redeeming ? "Redeeming…" : "Confirm"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
