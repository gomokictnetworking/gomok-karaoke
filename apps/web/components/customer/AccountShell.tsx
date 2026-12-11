"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CustomerDTO } from "@gomok/shared";
import { useCustomer } from "@/lib/customerSession";
import SignInForm from "./SignInForm";
import { Card, ErrorBox, SkeletonList, focusRing } from "./ui";
import { IconChevronLeft } from "./icons";

const NAV = [
  { href: "/account", label: "Home" },
  { href: "/account/history", label: "History" },
  { href: "/account/favorites", label: "Favorites" },
  { href: "/account/rewards", label: "Rewards" },
  { href: "/account/membership", label: "Membership" },
  { href: "/account/referrals", label: "Invite friends" },
  { href: "/account/notifications", label: "Updates" },
  { href: "/account/suggestions", label: "Suggest a song" },
  { href: "/account/feedback", label: "Feedback" },
  { href: "/account/profile", label: "Profile" },
];

/**
 * Frame for every /account page: title, a scrollable section nav, and (for
 * pages that need it) a sign-in gate. Pages that also work anonymously
 * (suggestions, feedback) pass requireSignIn={false} and get `customer`
 * as null.
 */
export default function AccountShell({
  title,
  requireSignIn = true,
  referralCode,
  signInIntro,
  children,
}: {
  title: string;
  requireSignIn?: boolean;
  referralCode?: string | null;
  signInIntro?: React.ReactNode;
  children: (customer: CustomerDTO | null) => React.ReactNode;
}) {
  const pathname = usePathname();
  const session = useCustomer();
  const customer = session.status === "signed-in" ? session.customer : null;
  const navRef = useRef<HTMLElement>(null);

  // Keep the current section's pill in view in the horizontally scrolling nav.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (active && navRef.current) navRef.current.scrollLeft = active.offsetLeft - 20;
  }, [pathname, customer]);

  let body: React.ReactNode;
  if (session.status === "unknown") body = <SkeletonList rows={3} />;
  else if (session.status === "error" && requireSignIn) body = <ErrorBox message={session.error} onRetry={session.refresh} />;
  else if (!customer && requireSignIn)
    body = (
      <Card>
        {signInIntro ?? (
          <>
            <h2 className="text-xl font-semibold tracking-tight text-white">Welcome</h2>
            <p className="mb-5 mt-1 text-sm text-white/45">Sign in with a one-time code - no password needed.</p>
          </>
        )}
        <SignInForm referralCode={referralCode} />
      </Card>
    );
  else body = children(customer);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col overflow-x-hidden px-5 pb-16 pt-6">
      <div className="mb-5 flex items-center justify-between text-sm">
        <Link href="/request" className={`inline-flex items-center gap-1 rounded-lg text-white/50 transition-colors duration-150 hover:text-white ${focusRing}`}>
          <IconChevronLeft className="h-4 w-4" /> Request songs
        </Link>
        {customer && <span className="max-w-[50%] truncate text-xs text-white/30">{customer.name || customer.email || customer.phone}</span>}
      </div>
      <h1 className="mb-4 text-[32px] font-semibold leading-tight tracking-tight text-white">{title}</h1>
      {(customer || !requireSignIn) && (
        <nav ref={navRef} aria-label="Account sections" className="-mx-5 mb-6 overflow-x-auto px-5 [scrollbar-width:none]">
          <ul className="flex w-max gap-1.5">
            {NAV.filter((n) => customer || n.href === "/account" || n.href === pathname).map((n) => {
              const active = pathname === n.href;
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={`block whitespace-nowrap rounded-full border px-3.5 py-2 text-[13px] transition-colors duration-150 ${focusRing} ${
                      active
                        ? "border-(--color-gold-500)/40 bg-(--color-gold-500)/10 font-medium text-(--color-gold-400)"
                        : "border-white/10 bg-white/[0.03] text-white/55 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    {n.label === "Home" && !customer ? "Sign in" : n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {body}
    </main>
  );
}
