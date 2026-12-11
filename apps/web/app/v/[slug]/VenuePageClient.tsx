"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublicQueueSnapshotDTO } from "@gomok/shared";
import { api, ApiError } from "@/lib/api";
import { type PublicVenuePageDTO, describeBenefits, errorMessage, formatDateTime, formatMoney } from "@/lib/customerApi";
import { Empty, ErrorBox, Pill, SectionTitle, Skeleton, cardClass, focusRing, primaryButtonClass } from "@/components/customer/ui";
import {
  IconChevronRight,
  IconCrown,
  IconMail,
  IconMic,
  IconMusic,
  IconPhone,
  IconPin,
  IconQueue,
  IconShare,
  IconUtensils,
  IconUser,
} from "@/components/customer/icons";

const QUEUE_POLL_MS = 20_000;

export default function VenuePageClient({ slug }: { slug: string }) {
  const [venue, setVenue] = useState<PublicVenuePageDTO | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [queue, setQueue] = useState<PublicQueueSnapshotDTO | null>(null);
  const [tick, setTick] = useState(0);
  const [menuTab, setMenuTab] = useState<string | null>(null);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    api
      .get<PublicVenuePageDTO>(`/api/public2a/venues/${encodeURIComponent(slug)}`)
      .then((v) => {
        if (cancelled) return;
        setVenue(v);
        setMenuTab(v.menu[0]?.id ?? null);
      })
      .catch((err) => !cancelled && setError({ message: errorMessage(err), notFound: err instanceof ApiError && err.status === 404 }));
    return () => {
      cancelled = true;
    };
  }, [slug, tick]);

  // "Live now" strip: the same privacy-limited snapshot the request page shows.
  useEffect(() => {
    if (!venue) return;
    const load = () =>
      api
        .get<PublicQueueSnapshotDTO>(`/api/requests/public-queue?venue=${encodeURIComponent(slug)}`)
        .then(setQueue)
        .catch(() => undefined);
    load();
    const t = setInterval(load, QUEUE_POLL_MS);
    return () => clearInterval(t);
  }, [venue, slug]);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: venue?.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // dismissed
    }
  }

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5">
        {error.notFound ? (
          <Empty icon={<IconMic />} title="Venue not found">
            This venue page doesn&apos;t exist or isn&apos;t public right now.
          </Empty>
        ) : (
          <ErrorBox message={error.message} onRetry={() => setTick((t) => t + 1)} />
        )}
      </main>
    );
  }

  if (!venue) return <VenueSkeleton />;

  const activeMenu = venue.menu.find((c) => c.id === menuTab) ?? venue.menu[0] ?? null;
  const hasContact = venue.address || venue.contactPhone || venue.contactEmail;

  return (
    <main className="mx-auto min-h-screen max-w-md overflow-x-hidden pb-32">
      <header className="relative overflow-hidden px-5 pb-8 pt-10">
        <div aria-hidden className="pointer-events-none absolute -top-32 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-(--color-gold-500)/15 blur-3xl" />
        <div className="relative flex items-start justify-between gap-4">
          {venue.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={venue.logoUrl} alt={`${venue.name} logo`} className="h-16 w-16 rounded-2xl border border-white/10 object-cover" />
          ) : (
            <span
              aria-hidden
              className="flex h-16 w-16 items-center justify-center rounded-2xl border border-(--color-gold-500)/30 bg-(--color-gold-500)/10 text-2xl font-semibold text-(--color-gold-400)"
            >
              {venue.name.charAt(0)}
            </span>
          )}
          <button
            onClick={share}
            aria-label="Share this venue"
            className={`flex h-11 items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 text-sm text-white/70 transition duration-150 hover:text-white active:scale-95 ${focusRing}`}
          >
            <IconShare className="h-4 w-4" /> {shared ? "Link copied" : "Share"}
          </button>
        </div>
        <h1 className="relative mt-6 text-[34px] font-semibold leading-[1.1] tracking-tight text-white">{venue.name}</h1>
        {venue.tagline && <p className="relative mt-2 text-[15px] text-white/55">{venue.tagline}</p>}
        {venue.seoDescription && venue.seoDescription !== venue.tagline && (
          <p className="relative mt-3 text-sm leading-relaxed text-white/45">{venue.seoDescription}</p>
        )}

        <div className={`${cardClass} relative mt-6 p-4`}>
          {queue === null ? (
            <Skeleton className="h-10" />
          ) : (
            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  queue.nowPlaying ? "live-pulse bg-(--color-gold-500) text-black" : "border border-white/10 text-white/40"
                }`}
              >
                <IconMic className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-[0.14em] text-white/40">{queue.nowPlaying ? "Live now" : "On stage"}</p>
                <p className="truncate text-sm text-white">
                  {queue.nowPlaying ? (
                    <>
                      {queue.nowPlaying.songTitle} <span className="text-white/45">· {queue.nowPlaying.artist}</span>
                    </>
                  ) : (
                    <span className="text-white/55">Nobody&apos;s singing right now</span>
                  )}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-white/50">
                <IconQueue className="h-4 w-4" /> {queue.pendingCount} queued
              </span>
            </div>
          )}
        </div>
      </header>

      <div className="space-y-9 px-5">
        <section>
          <SectionTitle>Upcoming events</SectionTitle>
          {venue.upcomingEvents.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">
              No events announced yet - every night is karaoke night.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {venue.upcomingEvents.map((e) => (
                <li key={e.id} className={`${cardClass} overflow-hidden`}>
                  {e.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.imageUrl} alt="" className="h-36 w-full object-cover" />
                  )}
                  <div className="flex gap-3 p-4">
                    <DateBadge iso={e.startsAt} />
                    <div className="min-w-0">
                      <p className="font-medium text-white">{e.title}</p>
                      <p className="text-xs text-white/45">
                        {formatDateTime(e.startsAt)}
                        {e.endsAt ? ` - ${formatDateTime(e.endsAt)}` : ""}
                      </p>
                      {e.description && <p className="mt-1.5 text-sm leading-relaxed text-white/55">{e.description}</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {venue.newSongs.length > 0 && (
          <section>
            <SectionTitle>New songs</SectionTitle>
            <ul className="-mx-5 flex snap-x gap-2.5 overflow-x-auto px-5 pb-2 [scrollbar-width:none]">
              {venue.newSongs.map((s) => (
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

        {venue.menu.length > 0 && (
          <section>
            <SectionTitle>Menu</SectionTitle>
            {venue.menu.length > 1 && (
              <div role="tablist" aria-label="Menu categories" className="-mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 [scrollbar-width:none]">
                {venue.menu.map((c) => (
                  <button
                    key={c.id}
                    role="tab"
                    aria-selected={activeMenu?.id === c.id}
                    onClick={() => setMenuTab(c.id)}
                    className={`whitespace-nowrap rounded-full border px-3.5 py-2 text-[13px] transition-colors duration-150 ${focusRing} ${
                      activeMenu?.id === c.id
                        ? "border-(--color-gold-500)/40 bg-(--color-gold-500)/10 text-(--color-gold-400)"
                        : "border-white/10 text-white/55 hover:text-white"
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            {activeMenu && venue.menu.length === 1 && <p className="mb-2 text-sm font-medium text-white/70">{activeMenu.name}</p>}
            {activeMenu && (
              <ul className={`${cardClass} divide-y divide-white/[0.06] px-4`} role="tabpanel" aria-label={activeMenu.name}>
                {activeMenu.items.length === 0 && <li className="py-4 text-sm text-white/40">Nothing in this category right now.</li>}
                {activeMenu.items.map((item) => (
                  <li key={item.id} className="flex gap-3 py-3.5">
                    {item.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[15px] text-white">
                        {item.name}
                        {item.isFeatured && <Pill tone="gold">Featured</Pill>}
                      </p>
                      {item.description && <p className="mt-0.5 text-sm text-white/45">{item.description}</p>}
                    </div>
                    {item.priceAmount !== null && (
                      <span className="shrink-0 text-sm tabular-nums text-white/75">{formatMoney(item.priceAmount, item.currency)}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {venue.membershipTiers.length > 0 && (
          <section>
            <SectionTitle>Membership</SectionTitle>
            <ul className="space-y-2.5">
              {venue.membershipTiers.map((t) => (
                <li key={t.id} className={`${cardClass} p-4`}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex items-center gap-2 font-medium text-white">
                      <IconCrown className="h-4 w-4 text-(--color-gold-400)" /> {t.name}
                    </p>
                    <span className="text-sm text-white/55">
                      {t.priceAmount > 0
                        ? `${formatMoney(t.priceAmount, t.currency)}${t.billingPeriod === "MONTHLY" ? " / mo" : t.billingPeriod === "YEARLY" ? " / yr" : ""}`
                        : "Free"}
                    </span>
                  </div>
                  {describeBenefits(t.benefits).length > 0 && (
                    <p className="mt-1.5 text-sm text-white/45">{describeBenefits(t.benefits).join(" · ")}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {hasContact && (
          <section>
            <SectionTitle>Find us</SectionTitle>
            <ul className={`${cardClass} divide-y divide-white/[0.06] px-4`}>
              {venue.address && (
                <li>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-3 py-3.5 text-sm text-white/80 hover:text-white ${focusRing}`}
                  >
                    <IconPin className="h-4 w-4 shrink-0 text-white/40" />
                    <span className="flex-1">{venue.address}</span>
                    <IconChevronRight className="h-4 w-4 text-white/30" />
                  </a>
                </li>
              )}
              {venue.contactPhone && (
                <li>
                  <a href={`tel:${venue.contactPhone}`} className={`flex items-center gap-3 py-3.5 text-sm text-white/80 hover:text-white ${focusRing}`}>
                    <IconPhone className="h-4 w-4 shrink-0 text-white/40" />
                    <span className="flex-1">{venue.contactPhone}</span>
                  </a>
                </li>
              )}
              {venue.contactEmail && (
                <li>
                  <a href={`mailto:${venue.contactEmail}`} className={`flex items-center gap-3 py-3.5 text-sm text-white/80 hover:text-white ${focusRing}`}>
                    <IconMail className="h-4 w-4 shrink-0 text-white/40" />
                    <span className="flex-1 truncate">{venue.contactEmail}</span>
                  </a>
                </li>
              )}
            </ul>
          </section>
        )}

        {venue.menu.length === 0 && (
          <p className="flex items-center justify-center gap-2 text-xs text-white/25">
            <IconUtensils className="h-3.5 w-3.5" /> Ask at the bar for tonight&apos;s food and drinks.
          </p>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/[0.06] bg-(--color-ink-950)/85 backdrop-blur">
        <div className="mx-auto flex max-w-md gap-2 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <Link href="/request" className={`${primaryButtonClass} flex-1`}>
            <IconMic className="h-4 w-4" /> Request a song
          </Link>
          <Link
            href="/account"
            aria-label="My account"
            className={`flex w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-white/70 transition duration-150 hover:text-white ${focusRing}`}
          >
            <IconUser className="h-5 w-5" />
          </Link>
        </div>
      </div>
    </main>
  );
}

function DateBadge({ iso }: { iso: string }) {
  const d = new Date(iso);
  return (
    <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-white/10 bg-black/30">
      <span className="text-[10px] uppercase tracking-wider text-(--color-gold-400)">{d.toLocaleString(undefined, { month: "short" })}</span>
      <span className="text-lg font-semibold leading-none text-white">{d.getDate()}</span>
    </span>
  );
}

function VenueSkeleton() {
  return (
    <main role="status" aria-label="Loading venue" className="mx-auto max-w-md space-y-4 px-5 pt-10">
      <Skeleton className="h-16 w-16 rounded-2xl" />
      <Skeleton className="h-9 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="mt-6 h-[72px] rounded-2xl" />
      <Skeleton className="mt-6 h-3 w-28" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
    </main>
  );
}
