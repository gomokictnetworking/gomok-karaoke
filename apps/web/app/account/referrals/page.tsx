"use client";

import { useEffect, useState } from "react";
import type { ReferralActivityDTO, ReferralLinkDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Card, ErrorBox, SectionTitle, SkeletonList, Stat, cardClass, focusRing, primaryButtonClass } from "@/components/customer/ui";
import { IconCheck, IconCopy, IconShare, IconUser } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, formatDate, useApiData } from "@/lib/customerApi";

export default function ReferralsPage() {
  return <AccountShell title="Invite friends">{() => <Referrals />}</AccountShell>;
}

/**
 * Invite URL built from this app's own origin, so it opens the join page on
 * whatever host the customer is using (the backend's `url` field points at
 * a /r/<code> route on its configured first web origin).
 */
function inviteUrl(code: string): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/account/join?ref=${encodeURIComponent(code)}`;
}

function Referrals() {
  const { data, error, reload } = useApiData<ReferralActivityDTO>("/api/customer/referrals");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);

  async function createLink() {
    setCreating(true);
    setCreateError(null);
    try {
      await api.post<ReferralLinkDTO>("/api/customer/referrals/links", { kind: "GENERAL" });
      reload();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonList rows={3} label="Loading invites" />;

  const usable = data.links.filter(
    (l) => (!l.expiresAt || new Date(l.expiresAt) > new Date()) && (l.maxUses === null || l.usesCount < l.maxUses)
  );
  const primary = usable[0] ?? null;

  return (
    <div className="space-y-6">
      <section className={`${cardClass} relative overflow-hidden p-6`}>
        <div aria-hidden className="pointer-events-none absolute -left-16 -top-20 h-48 w-48 rounded-full bg-(--color-gold-500)/10 blur-3xl" />
        <h2 className="text-xl font-semibold tracking-tight text-white">Bring your crew</h2>
        <p className="mt-1 text-sm text-white/50">
          Share your link. When a friend signs up with it, you earn reward points.
        </p>
        {primary ? (
          <div className="mt-5">
            <ShareRow link={primary} canShare={canShare} />
          </div>
        ) : (
          <button onClick={createLink} disabled={creating} className={`${primaryButtonClass} mt-5 w-full`}>
            <IconShare className="h-4 w-4" /> {creating ? "Creating…" : "Create my invite link"}
          </button>
        )}
        {createError && <p role="alert" className="mt-2 text-sm text-rose-300">{createError}</p>}
      </section>

      <Card>
        <div className="grid grid-cols-2 gap-5">
          <Stat value={data.totalAccepted} label="Friends joined" />
          <Stat value={data.links.reduce((n, l) => n + l.usesCount, 0)} label="Link uses" />
        </div>
      </Card>

      {data.links.length > 1 && (
        <section>
          <SectionTitle>All your links</SectionTitle>
          <ul className="space-y-2">
            {data.links.map((l) => (
              <li key={l.id} className={`${cardClass} p-4`}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-mono text-white/85">{l.code}</span>
                  <span className="text-xs text-white/40">
                    {l.usesCount}
                    {l.maxUses !== null ? ` / ${l.maxUses}` : ""} uses · {formatDate(l.createdAt)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>Recently joined</SectionTitle>
        {data.recentAccepted.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">
            No one has joined with your link yet.
          </p>
        ) : (
          <ul className={`${cardClass} divide-y divide-white/[0.06] px-4`}>
            {data.recentAccepted.map((r, i) => (
              <li key={i} className="flex items-center gap-3 py-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-white/40">
                  <IconUser className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-white/85">{r.referredName || "A new singer"}</span>
                <span className="shrink-0 text-xs text-white/35">{formatDate(r.redeemedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ShareRow({ link, canShare }: { link: ReferralLinkDTO; canShare: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = inviteUrl(link.code);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Join me for karaoke", text: "Sing with me tonight - join with my invite:", url });
    } catch {
      // user dismissed the share sheet
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 p-1.5 pl-4">
        <span className="min-w-0 flex-1 truncate font-mono text-sm text-white/75" title={url}>
          {url.replace(/^https?:\/\//, "")}
        </span>
        <button
          onClick={copy}
          aria-label="Copy invite link"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3.5 py-2.5 text-sm text-white transition duration-150 hover:bg-white/[0.14] active:scale-95 ${focusRing}`}
        >
          {copied ? <IconCheck className="h-4 w-4 text-emerald-300" /> : <IconCopy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {canShare && (
        <button onClick={share} className={`${primaryButtonClass} w-full`}>
          <IconShare className="h-4 w-4" /> Share invite
        </button>
      )}
      <p className="text-xs text-white/35">
        Code <span className="font-mono text-white/60">{link.code}</span> · used {link.usesCount}
        {link.maxUses !== null ? ` of ${link.maxUses}` : ""} time{link.usesCount === 1 ? "" : "s"}
      </p>
    </div>
  );
}
