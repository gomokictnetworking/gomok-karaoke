"use client";

import type { CustomerMembershipDTO, MembershipTierDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Empty, ErrorBox, Pill, SectionTitle, SkeletonList, cardClass } from "@/components/customer/ui";
import { IconCheck, IconCrown } from "@/components/customer/icons";
import { describeBenefits, formatDate, formatMoney, useApiData } from "@/lib/customerApi";

export default function MembershipPage() {
  return <AccountShell title="Membership">{() => <Membership />}</AccountShell>;
}

const PERIOD: Record<string, string> = { NONE: "", MONTHLY: " / month", YEARLY: " / year" };

function Membership() {
  const tiers = useApiData<{ tiers: MembershipTierDTO[] }>("/api/customer/membership/tiers");
  const mine = useApiData<CustomerMembershipDTO | null>("/api/customer/membership");

  const error = tiers.error || mine.error;
  if (error && (!tiers.data || mine.loading))
    return (
      <ErrorBox
        message={error}
        onRetry={() => {
          tiers.reload();
          mine.reload();
        }}
      />
    );
  if (!tiers.data || mine.loading) return <SkeletonList rows={3} label="Loading membership" />;

  const membership = mine.data;
  const activeTierId = membership?.status === "ACTIVE" ? membership.tier.id : null;

  return (
    <div className="space-y-6">
      {membership ? (
        <section className={`${cardClass} relative overflow-hidden p-6`}>
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-(--color-gold-500)/15 blur-3xl" />
          <div className="flex items-center gap-2 text-(--color-gold-400)">
            <IconCrown className="h-5 w-5" />
            <span className="text-[11px] uppercase tracking-[0.16em]">Your membership</span>
          </div>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-white">{membership.tier.name}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-white/50">
            <Pill tone={membership.status === "ACTIVE" ? "green" : "default"}>
              {membership.status === "ACTIVE" ? "Active" : membership.status === "EXPIRED" ? "Expired" : "Canceled"}
            </Pill>
            {membership.currentPeriodEnd && (
              <span>
                {membership.autoRenew ? "Renews" : "Ends"} {formatDate(membership.currentPeriodEnd)}
              </span>
            )}
          </div>
          <p className="mt-3 text-xs text-white/35">Member since {formatDate(membership.startedAt)}</p>
        </section>
      ) : (
        <section className={`${cardClass} p-5`}>
          <p className="font-medium text-white">You&apos;re not a member yet</p>
          <p className="mt-1 text-sm text-white/45">
            {tiers.data.tiers.length > 0
              ? "Memberships are arranged with the venue. Ask a staff member to join any tier below."
              : "Memberships are arranged with the venue's staff."}
          </p>
        </section>
      )}

      <section>
        <SectionTitle>Tiers at this venue</SectionTitle>
        {tiers.data.tiers.length === 0 ? (
          <Empty icon={<IconCrown />} title="No membership tiers yet">
            This venue doesn&apos;t offer memberships at the moment.
          </Empty>
        ) : (
          <ul className="space-y-2.5">
            {tiers.data.tiers.map((t) => {
              const benefits = describeBenefits(t.benefits);
              const current = t.id === activeTierId;
              return (
                <li
                  key={t.id}
                  className={`${cardClass} p-5 ${current ? "!border-(--color-gold-500)/40" : ""}`}
                  aria-current={current ? "true" : undefined}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold tracking-tight text-white">{t.name}</p>
                      <p className="text-sm text-white/50">
                        {t.priceAmount > 0 ? `${formatMoney(t.priceAmount, t.currency)}${PERIOD[t.billingPeriod] ?? ""}` : "Free"}
                      </p>
                    </div>
                    {current && <Pill tone="gold">Your tier</Pill>}
                  </div>
                  {benefits.length > 0 && (
                    <ul className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3">
                      {benefits.map((b) => (
                        <li key={b} className="flex items-start gap-2 text-sm text-white/70">
                          <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-(--color-gold-400)" /> {b}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
