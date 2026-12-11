"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AccountShell from "@/components/customer/AccountShell";
import { Card, Empty, ErrorBox, Pill, SectionTitle, Skeleton, Stat, cardClass, focusRing } from "@/components/customer/ui";
import {
  IconBell,
  IconCalendar,
  IconChevronRight,
  IconClock,
  IconGift,
  IconHeart,
  IconLightbulb,
  IconMessage,
  IconMic,
  IconMusic,
  IconShare,
  IconCrown,
} from "@/components/customer/icons";
import { useCustomer } from "@/lib/customerSession";
import { type CustomerDashboardDTO, QUEUE_STATUS_LABELS, formatDateTime, useApiData } from "@/lib/customerApi";

/** Only same-site relative paths are honoured for ?next= (no open redirects). */
function safeNext(next: string | null): string | null {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export default function AccountHome() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const session = useCustomer();

  useEffect(() => {
    if (session.status === "signed-in" && next) router.replace(next);
  }, [session.status, next, router]);

  return (
    <AccountShell title="My account">
      {() => (next ? <SkeletonHome /> : <Dashboard />)}
    </AccountShell>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function Dashboard() {
  const { data, error, reload } = useApiData<CustomerDashboardDTO>("/api/customer/dashboard");

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonHome />;

  const { customer, performanceStats, loyalty, membership, unreadNotificationCount } = data;
  const firstName = customer.name?.split(" ")[0];

  const links = [
    { href: "/account/history", label: "History", icon: <IconClock />, hint: `${performanceStats.totalPerformances} sung` },
    { href: "/account/favorites", label: "Favorites", icon: <IconHeart />, hint: `${data.favoriteSongs.length} saved` },
    { href: "/account/rewards", label: "Rewards", icon: <IconGift />, hint: `${loyalty.balance} pts` },
    { href: "/account/referrals", label: "Invite friends", icon: <IconShare />, hint: `${data.referrals.totalAccepted} joined` },
    {
      href: "/account/notifications",
      label: "Updates",
      icon: <IconBell />,
      hint: unreadNotificationCount ? `${unreadNotificationCount} new` : "All read",
      badge: unreadNotificationCount > 0,
    },
    { href: "/account/suggestions", label: "Suggest a song", icon: <IconLightbulb />, hint: `${data.mySuggestions.length} sent` },
  ];

  return (
    <div className="space-y-6">
      <section className={`${cardClass} relative overflow-hidden p-6`}>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-(--color-gold-500)/10 blur-3xl"
        />
        <p className="text-sm text-white/45">{greeting()}</p>
        <h2 className="mt-0.5 text-2xl font-semibold tracking-tight text-white">{firstName ?? "Welcome back"}</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {membership ? (
            <Pill tone="gold">
              <IconCrown className="mr-1 h-3 w-3" /> {membership.tier.name}
            </Pill>
          ) : (
            <Link href="/account/membership" className={`rounded-full ${focusRing}`}>
              <Pill>No membership</Pill>
            </Link>
          )}
        </div>
        <div className="mt-6 grid grid-cols-3 gap-4 border-t border-white/[0.06] pt-5">
          <Stat value={performanceStats.totalPerformances} label="Songs sung" />
          <Stat value={loyalty.balance} label="Points" />
          <Stat value={data.referrals.totalAccepted} label="Friends" />
        </div>
        {!customer.name && (
          <Link
            href="/account/profile"
            className={`mt-5 flex items-center justify-between rounded-xl border border-(--color-gold-500)/25 bg-(--color-gold-500)/[0.07] px-4 py-3 text-sm text-(--color-gold-400) transition-colors duration-150 hover:bg-(--color-gold-500)/[0.12] ${focusRing}`}
          >
            Add your name so the host can call you up
            <IconChevronRight className="h-4 w-4" />
          </Link>
        )}
      </section>

      <section>
        <SectionTitle>On tonight</SectionTitle>
        {data.currentRequests.length === 0 ? (
          <Empty
            icon={<IconMic />}
            title="No songs in the queue"
            action={
              <Link href="/request" className={`inline-flex items-center gap-1 rounded-lg text-sm font-medium text-(--color-gold-400) ${focusRing}`}>
                Request a song <IconChevronRight className="h-4 w-4" />
              </Link>
            }
          >
            Requests you make while signed in appear here.
          </Empty>
        ) : (
          <ul className="space-y-2">
            {data.currentRequests.map((r) => (
              <li key={r.id} className={`${cardClass} flex items-center gap-3 p-4`}>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    r.status === "PLAYING" ? "live-pulse bg-(--color-gold-500) text-black" : "border border-white/10 bg-white/[0.04] text-white/50"
                  }`}
                >
                  <IconMic className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-white">{r.song.title}</div>
                  <div className="truncate text-sm text-white/40">
                    {r.singerName} · {r.song.artist}
                  </div>
                </div>
                <Pill tone={r.status === "PLAYING" ? "gold" : "default"}>{QUEUE_STATUS_LABELS[r.status] ?? r.status}</Pill>
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav aria-label="Account" className="grid grid-cols-2 gap-2.5">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`group ${cardClass} relative flex flex-col gap-3 p-4 transition duration-150 hover:border-white/20 active:scale-[0.98] ${focusRing}`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400) [&>svg]:h-[18px] [&>svg]:w-[18px]">
              {l.icon}
            </span>
            <span>
              <span className="block text-[15px] font-medium text-white">{l.label}</span>
              <span className="block text-xs text-white/40">{l.hint}</span>
            </span>
            {l.badge && <span className="absolute right-4 top-4 h-2 w-2 rounded-full bg-(--color-gold-500)" aria-label="Unread" />}
          </Link>
        ))}
      </nav>

      {data.upcomingEvents.length > 0 && (
        <section>
          <SectionTitle>Upcoming events</SectionTitle>
          <ul className="space-y-2">
            {data.upcomingEvents.slice(0, 4).map((e) => (
              <li key={e.id}>
                <Card className="!p-4">
                  <div className="flex gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 text-(--color-gold-400)">
                      <IconCalendar className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="font-medium text-white">{e.title}</div>
                      <div className="text-xs text-white/45">{formatDateTime(e.startsAt)}</div>
                      {e.description && <p className="mt-1 line-clamp-2 text-sm text-white/50">{e.description}</p>}
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.newSongs.length > 0 && (
        <section>
          <SectionTitle>New in the library</SectionTitle>
          <ul className="-mx-5 flex snap-x gap-2.5 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
            {data.newSongs.map((s) => (
              <li key={s.id} className="snap-start">
                <Link
                  href={`/request?q=${encodeURIComponent(s.title)}`}
                  className={`${cardClass} flex h-28 w-40 flex-col justify-between p-3.5 transition duration-150 hover:border-(--color-gold-500)/30 ${focusRing}`}
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400)">
                    <IconMusic className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-white">{s.title}</span>
                    <span className="block truncate text-xs text-white/40">{s.artist}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link
        href="/account/feedback"
        className={`flex items-center justify-between rounded-2xl border border-white/10 px-4 py-4 text-sm text-white/60 transition-colors duration-150 hover:border-white/20 hover:text-white ${focusRing}`}
      >
        <span className="flex items-center gap-3">
          <IconMessage className="h-4 w-4 text-white/40" /> How was your night? Leave feedback
        </span>
        <IconChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function SkeletonHome() {
  return (
    <div role="status" aria-label="Loading your account" className="space-y-6">
      <div className={`${cardClass} space-y-3 p-6`}>
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-40" />
        <div className="grid grid-cols-3 gap-4 pt-5">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
