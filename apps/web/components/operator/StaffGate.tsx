"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, logout, type AuthUser } from "@/lib/useAuth";

/** Session check for staff screens: skeleton while checking, redirect to sign-in when there's no session. */
export default function StaffGate({ children }: { children: (user: AuthUser, signOut: () => void) => React.ReactNode }) {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.status === "unauthenticated") router.replace("/operator/login");
  }, [auth.status, router]);

  if (auth.status !== "authenticated") {
    return (
      <div className="min-h-screen p-4 lg:p-6" aria-busy="true">
        <div className="mb-6 space-y-2">
          <div className="h-3 w-32 animate-pulse rounded bg-white/[0.06]" />
          <div className="h-7 w-72 animate-pulse rounded-lg bg-white/[0.06]" />
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.04]" />
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.04]" />
        </div>
        <p className="sr-only">{auth.status === "loading" ? "Checking your session…" : "Redirecting to sign in…"}</p>
      </div>
    );
  }

  return (
    <>
      {children(auth.user, async () => {
        await logout();
        router.replace("/operator/login");
      })}
    </>
  );
}
