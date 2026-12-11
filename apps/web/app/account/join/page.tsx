"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ResolvedReferralDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Skeleton, focusRing, primaryButtonClass } from "@/components/customer/ui";
import { IconMic } from "@/components/customer/icons";
import { useApiData } from "@/lib/customerApi";

export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <Join />
    </Suspense>
  );
}

/** Landing page for a friend's invite link: shows who invited you, then signs you up with their code. */
function Join() {
  const code = (useSearchParams().get("ref") ?? "").trim();
  const router = useRouter();
  const { data, error } = useApiData<ResolvedReferralDTO>(code ? `/api/customer/referrals/resolve/${encodeURIComponent(code)}` : null);
  const validCode = code && data ? code : null;

  const intro = (
    <div className="mb-5">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-(--color-gold-500)/10 text-(--color-gold-400)">
        <IconMic className="h-5 w-5" />
      </span>
      {!code ? (
        <h2 className="text-xl font-semibold tracking-tight text-white">Join the karaoke night</h2>
      ) : !data && !error ? (
        <Skeleton className="h-6 w-48" />
      ) : data ? (
        <h2 className="text-xl font-semibold tracking-tight text-white">
          {data.referrerName ? `${data.referrerName} invited you` : "You've been invited"} to sing
        </h2>
      ) : (
        <h2 className="text-xl font-semibold tracking-tight text-white">Join the karaoke night</h2>
      )}
      <p className="mt-1 text-sm text-white/45">
        {code && error
          ? "That invite link isn't valid any more, but you can still create an account."
          : "Create your account with a one-time code to request songs, save favorites and earn points."}
      </p>
    </div>
  );

  return (
    <AccountShell title="Welcome" referralCode={validCode} signInIntro={intro}>
      {(customer) => <SignedIn name={customer?.name ?? null} onContinue={() => router.push("/request")} />}
    </AccountShell>
  );
}

function SignedIn({ name, onContinue }: { name: string | null; onContinue: () => void }) {
  return (
    <div className="space-y-4 text-center">
      <p className="text-lg text-white">You&apos;re in{name ? `, ${name.split(" ")[0]}` : ""}.</p>
      <button onClick={onContinue} className={`${primaryButtonClass} w-full`}>
        Request a song
      </button>
      <Link href="/account" className={`inline-block rounded-lg text-sm text-white/50 underline underline-offset-4 hover:text-white ${focusRing}`}>
        Go to my account
      </Link>
    </div>
  );
}
