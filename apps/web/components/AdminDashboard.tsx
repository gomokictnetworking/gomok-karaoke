"use client";

import { useState } from "react";
import type { AuthUser } from "@/lib/useAuth";
import SongsTab from "./admin/SongsTab";
import TablesTab from "./admin/TablesTab";
import BrandingTab from "./admin/BrandingTab";
import HistoryTab from "./admin/HistoryTab";

const TABS = ["Songs", "Tables & QR", "Branding", "History"] as const;
type Tab = (typeof TABS)[number];

const ADMIN_ROLES = new Set(["VENUE_ADMIN", "SUPER_ADMIN"]);

export default function AdminDashboard({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("Songs");
  const canManage = ADMIN_ROLES.has(user.roleKey);

  return (
    <div className="min-h-screen bg-(--color-ink-950) p-4 lg:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">GOMOK Karaoke - Admin</h1>
          <p className="text-xs text-white/40">
            {user.email} ({user.roleKey}){!canManage && " · read-only"}
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/operator" className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/70">
            Operator Station
          </a>
          <button onClick={onSignOut} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/70">
            Sign out
          </button>
        </div>
      </header>

      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium ${
              tab === t ? "bg-(--color-gold-500) text-black" : "text-white/60 hover:text-white"
            }`}
          >
            {t}
          </button>
        ))}
      </nav>

      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 lg:p-5">
        {tab === "Songs" && <SongsTab canManage={canManage} />}
        {tab === "Tables & QR" && <TablesTab canManage={canManage} />}
        {tab === "Branding" && <BrandingTab canManage={canManage} />}
        {tab === "History" && <HistoryTab />}
      </div>
    </div>
  );
}
