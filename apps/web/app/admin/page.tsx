"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth, logout } from "@/lib/useAuth";
import AdminDashboard from "@/components/AdminDashboard";

export default function AdminPage() {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (auth.status === "unauthenticated") router.replace("/admin/login");
  }, [auth.status, router]);

  if (auth.status === "loading") return <Centered>Loading…</Centered>;
  if (auth.status !== "authenticated") return <Centered>Redirecting to sign in…</Centered>;

  return (
    <AdminDashboard
      user={auth.user}
      onSignOut={async () => {
        await logout();
        router.replace("/admin/login");
      }}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center text-white/50">{children}</div>;
}
