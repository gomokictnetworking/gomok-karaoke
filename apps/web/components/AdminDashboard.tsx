"use client";

import { useEffect, useMemo, useState } from "react";
import type { ComponentType } from "react";
import type { AuthUser } from "@/lib/useAuth";
import { ADMIN_OR_OPERATOR, ADMIN_ROLES, isAdminRole } from "@/lib/adminApi";
import { ToastProvider } from "./admin/ui";
import OverviewTab from "./admin/OverviewTab";
import SongsTab from "./admin/SongsTab";
import TablesTab from "./admin/TablesTab";
import VenueSettingsTab from "./admin/VenueSettingsTab";
import DisplaysTab from "./admin/DisplaysTab";
import PromotionsTab from "./admin/PromotionsTab";
import StationsTab from "./admin/StationsTab";
import UsersTab from "./admin/UsersTab";
import RotationTab from "./admin/RotationTab";
import CustomersTab from "./admin/CustomersTab";
import SegmentsTab from "./admin/SegmentsTab";
import MembershipsTab from "./admin/MembershipsTab";
import QueuePrivilegesTab from "./admin/QueuePrivilegesTab";
import LoyaltyTab from "./admin/LoyaltyTab";
import AcceptanceTab from "./admin/AcceptanceTab";
import SuggestionsTab from "./admin/SuggestionsTab";
import FeedbackTab from "./admin/FeedbackTab";
import AnnouncementsTab from "./admin/AnnouncementsTab";
import EventsTab from "./admin/EventsTab";
import MenuTab from "./admin/MenuTab";
import AnalyticsTab from "./admin/AnalyticsTab";
import AuditLogTab from "./admin/AuditLogTab";
import HistoryTab from "./admin/HistoryTab";
import DiagnosticsTab from "./admin/DiagnosticsTab";

export interface ScreenProps {
  user: AuthUser;
  /** True for VENUE_ADMIN / SUPER_ADMIN - the only roles the server lets write. */
  canManage: boolean;
  navigate: (screen: string) => void;
}

interface ScreenDef {
  key: string;
  label: string;
  /** Roles the server allows to read this screen's main GET endpoint. */
  roles: readonly string[];
  component: ComponentType<ScreenProps>;
}

const STAFF_UP = [...ADMIN_OR_OPERATOR, "STAFF"] as const;

const SECTIONS: { title: string; screens: ScreenDef[] }[] = [
  {
    title: "",
    screens: [{ key: "overview", label: "Overview", roles: ADMIN_OR_OPERATOR, component: OverviewTab }],
  },
  {
    title: "Library",
    screens: [{ key: "songs", label: "Songs, versions & AI", roles: ADMIN_OR_OPERATOR, component: SongsTab }],
  },
  {
    title: "Venue",
    screens: [
      { key: "settings", label: "Branding & settings", roles: ADMIN_OR_OPERATOR, component: VenueSettingsTab },
      { key: "tables", label: "Tables & QR codes", roles: STAFF_UP, component: TablesTab },
      { key: "displays", label: "TV displays", roles: ADMIN_OR_OPERATOR, component: DisplaysTab },
      { key: "promotions", label: "Idle-screen promotions", roles: ADMIN_OR_OPERATOR, component: PromotionsTab },
      { key: "stations", label: "Request stations", roles: ADMIN_OR_OPERATOR, component: StationsTab },
      { key: "rotation", label: "Singer rotation", roles: ADMIN_OR_OPERATOR, component: RotationTab },
      { key: "users", label: "Staff & roles", roles: ADMIN_ROLES, component: UsersTab },
    ],
  },
  {
    title: "Customers",
    screens: [
      { key: "customers", label: "CRM", roles: ADMIN_OR_OPERATOR, component: CustomersTab },
      { key: "segments", label: "Segments", roles: ADMIN_OR_OPERATOR, component: SegmentsTab },
      { key: "approvals", label: "Acceptance & approvals", roles: ADMIN_OR_OPERATOR, component: AcceptanceTab },
      { key: "memberships", label: "Membership tiers", roles: ADMIN_OR_OPERATOR, component: MembershipsTab },
      { key: "privileges", label: "Queue privileges", roles: ADMIN_OR_OPERATOR, component: QueuePrivilegesTab },
      { key: "loyalty", label: "Loyalty & rewards", roles: ADMIN_OR_OPERATOR, component: LoyaltyTab },
      { key: "suggestions", label: "Song suggestions", roles: ADMIN_OR_OPERATOR, component: SuggestionsTab },
      { key: "feedback", label: "Feedback", roles: ADMIN_OR_OPERATOR, component: FeedbackTab },
      { key: "announcements", label: "Announcements", roles: ADMIN_ROLES, component: AnnouncementsTab },
      { key: "events", label: "Events", roles: ADMIN_OR_OPERATOR, component: EventsTab },
      { key: "menu", label: "Menu", roles: ADMIN_OR_OPERATOR, component: MenuTab },
      { key: "analytics", label: "Analytics", roles: ADMIN_ROLES, component: AnalyticsTab },
      { key: "audit", label: "Audit log", roles: ADMIN_ROLES, component: AuditLogTab },
    ],
  },
  {
    title: "System",
    screens: [
      { key: "history", label: "Play history", roles: ADMIN_OR_OPERATOR, component: HistoryTab },
      { key: "diagnostics", label: "Diagnostics, logs & fleet", roles: ADMIN_OR_OPERATOR, component: DiagnosticsTab },
    ],
  },
];

function readHash(): string {
  if (typeof window === "undefined") return "";
  return window.location.hash.replace(/^#/, "");
}

export default function AdminDashboard({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const canManage = isAdminRole(user.roleKey);

  const sections = useMemo(
    () =>
      SECTIONS.map((s) => ({ ...s, screens: s.screens.filter((sc) => sc.roles.includes(user.roleKey)) })).filter(
        (s) => s.screens.length > 0
      ),
    [user.roleKey]
  );
  const allowed = useMemo(() => sections.flatMap((s) => s.screens), [sections]);

  const [active, setActive] = useState<string>("");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const sync = () => setActive(readHash());
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const activeKey = active.split("?")[0];
  const current = allowed.find((s) => s.key === activeKey) ?? allowed[0];

  function navigate(key: string) {
    window.location.hash = key;
    setActive(key);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }

  const Screen = current?.component;

  return (
    <ToastProvider>
      <div className="min-h-screen bg-(--color-ink-950) lg:flex">
        {/* Sidebar */}
        <aside
          className={`${menuOpen ? "block" : "hidden"} fixed inset-y-0 left-0 z-30 w-64 overflow-y-auto border-r border-white/10 bg-(--color-ink-900) lg:sticky lg:top-0 lg:block lg:h-screen lg:shrink-0`}
        >
          <div className="border-b border-white/10 px-4 py-4">
            <div className="text-sm font-semibold tracking-wide text-(--color-gold-400)">GOMOK Karaoke</div>
            <div className="text-xs text-white/40">Back office</div>
          </div>
          <nav className="space-y-4 p-3" aria-label="Admin sections">
            {sections.map((section) => (
              <div key={section.title || "top"}>
                {section.title && <div className="mb-1 px-2 text-[11px] font-semibold tracking-wider text-white/30 uppercase">{section.title}</div>}
                <ul className="space-y-0.5">
                  {section.screens.map((s) => (
                    <li key={s.key}>
                      <button
                        onClick={() => navigate(s.key)}
                        aria-current={current?.key === s.key ? "page" : undefined}
                        className={`relative w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/60 focus-visible:outline-none ${
                          current?.key === s.key
                            ? "bg-white/[0.07] font-medium text-white before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-(--color-gold-500)"
                            : "text-white/55 hover:bg-white/[0.04] hover:text-white"
                        }`}
                      >
                        {s.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </aside>
        {menuOpen && <div className="fixed inset-0 z-20 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} />}

        {/* Main */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-(--color-ink-950)/90 px-4 py-3 backdrop-blur lg:px-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70 lg:hidden"
                aria-label="Toggle navigation"
              >
                ☰
              </button>
              <div>
                <h1 className="text-sm font-semibold text-white">{current?.label ?? "Admin"}</h1>
                <p className="text-xs text-white/40">
                  {user.email} ({user.roleKey}){!canManage && " · limited access"}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <a href="/operator" className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 hover:text-white">
                Operator Station
              </a>
              <button onClick={onSignOut} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70 hover:text-white">
                Sign out
              </button>
            </div>
          </header>
          <main className="p-4 lg:p-6">
            {Screen ? (
              <Screen key={current.key} user={user} canManage={canManage} navigate={navigate} />
            ) : (
              <p className="text-white/50">Your role ({user.roleKey}) has no access to the admin back office.</p>
            )}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
