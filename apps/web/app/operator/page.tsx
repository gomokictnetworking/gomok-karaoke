"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, logout } from "@/lib/useAuth";
import OperatorDashboard from "@/components/OperatorDashboard";

export default function OperatorPage() {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.status === "unauthenticated") router.replace("/operator/login");
  }, [auth.status, router]);

  if (auth.status === "loading") return <Centered>Loading…</Centered>;
  if (auth.status !== "authenticated") return <Centered>Redirecting to sign in…</Centered>;

  return (
    <OperatorDashboard
      user={auth.user}
      onSignOut={async () => {
        await logout();
        router.replace("/operator/login");
      }}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center text-white/50">{children}</div>;
}
