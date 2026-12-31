"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  Briefcase,
  Coins,
  FileSearch,
  Flag,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareHeart,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { adminFetch, type AdminSessionProfile } from "@/lib/admin-client";
import type { AdminPermission } from "@/lib/admin-security";
import { AdminAuthGate } from "@/components/admin/AdminAuthGate";
import { AdminDashboardView } from "@/components/admin/AdminDashboardView";
import { AdminFeedbackView } from "@/components/admin/AdminFeedbackView";
import { AdminNotificationsView } from "@/components/admin/AdminNotificationsView";
import {
  AdminOffersView,
  AdminReportsView,
  AdminUsersView,
} from "@/components/admin/AdminUsersReportsOffersViews";
import {
  AdminAuditView,
  AdminConfigView,
  AdminFinanceView,
  AdminSecurityView,
  AdminTeamView,
} from "@/components/admin/AdminFinanceConfigTeamAuditViews";

type AdminSection =
  | "dashboard"
  | "notifications"
  | "users"
  | "reports"
  | "feedback"
  | "offers"
  | "finance"
  | "config"
  | "admins"
  | "audit"
  | "security";

interface NavItem {
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
  requiredPerm?: AdminPermission;
}

const NAV_ITEMS: readonly NavItem[] = [
  { id: "dashboard", label: "Vue d'ensemble", icon: LayoutDashboard, requiredPerm: "dashboard.read" },
  { id: "notifications", label: "Notifications", icon: Bell, requiredPerm: "dashboard.read" },
  { id: "users", label: "Utilisateurs", icon: Users, requiredPerm: "users.read" },
  { id: "reports", label: "Signalements", icon: Flag, requiredPerm: "reports.read" },
  { id: "feedback", label: "Avis & bugs", icon: MessageSquareHeart, requiredPerm: "reports.read" },
  { id: "offers", label: "Prestations", icon: Briefcase, requiredPerm: "offers.read" },
  { id: "finance", label: "Finances", icon: Coins, requiredPerm: "finance.read" },
  { id: "config", label: "Configuration", icon: Settings2, requiredPerm: "config.read" },
  { id: "admins", label: "Administrateurs", icon: ShieldCheck, requiredPerm: "admin.team_read" },
  { id: "audit", label: "Journal d'activité", icon: FileSearch, requiredPerm: "audit.read" },
  { id: "security", label: "Paramètres de sécurité", icon: Lock },
];

function AdminBackofficeShell({
  profile,
  triggerReauth,
  logout,
}: {
  profile: AdminSessionProfile;
  triggerReauth: () => Promise<void>;
  logout: () => Promise<void>;
}) {
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [globalSearch, setGlobalSearch] = useState("");
  const [usersQuery, setUsersQuery] = useState("");
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const mobileDrawerRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    let active = true;
    adminFetch<{ unreadCount: number }>("/api/admin/notifications?limit=1")
      .then((res) => {
        if (active && typeof res.unreadCount === "number") {
          setUnreadAlerts(res.unreadCount);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.requiredPerm || profile.permissions.includes(item.requiredPerm)
  );

  function selectSection(next: AdminSection) {
    setSection(next);
    if (mobileDrawerRef.current?.open) {
      mobileDrawerRef.current.close();
    }
  }

  function handleGlobalSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = globalSearch.trim();
    if (!cleaned) return;
    setUsersQuery(cleaned);
    setSection("users");
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between gap-4 p-4">
      <div className="space-y-4">
        <div className="flex items-center gap-2.5 px-2 pt-1">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-client-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-base font-bold text-slate-900">ProxyJob Admin</p>
            <p className="text-[11px] font-bold uppercase tracking-wider text-client-700">
              {profile.role}
            </p>
          </div>
        </div>

        <nav aria-label="Navigation administration" className="space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => selectSection(item.id)}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? "bg-client-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === "notifications" && unreadAlerts > 0 && (
                  <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                    {unreadAlerts > 99 ? "99+" : unreadAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs">
        <p className="truncate font-semibold text-slate-900">{profile.email}</p>
        {profile.proxyjobId && <ProxyJobIdBadge proxyjobId={profile.proxyjobId} variant="inline" />}
        <div className="flex gap-2 pt-1">
          <Link
            href="/"
            className="flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            Voir le site
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-[11px] font-semibold text-white"
          >
            <LogOut className="h-3 w-3" /> Quitter
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)] lg:grid lg:grid-cols-[16.25rem_minmax(0,1fr)]">
      {/* Sidebar permanente Desktop */}
      <aside className="hidden border-r border-slate-200/90 bg-white lg:block">
        <div className="sticky top-0 h-dvh overflow-y-auto">{sidebarContent}</div>
      </aside>

      {/* Drawer Mobile / Tablette (<dialog> top layer) */}
      <dialog
        ref={mobileDrawerRef}
        aria-label="Menu de navigation ProxyJob Admin"
        onClose={() => {
          if (mobileDrawerRef.current) mobileDrawerRef.current.returnValue = "";
        }}
        className="m-0 h-dvh max-h-none w-[min(18rem,85vw)] border-r border-slate-200 bg-white p-0 shadow-2xl lg:hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="font-display text-sm font-bold text-slate-900">Menu Admin</span>
          <button
            type="button"
            onClick={() => mobileDrawerRef.current?.close()}
            aria-label="Fermer le menu"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {sidebarContent}
      </dialog>

      <div className="flex min-w-0 flex-col">
        {/* En-tête professionnel avec recherche globale */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => mobileDrawerRef.current?.showModal()}
                aria-label="Ouvrir le menu d'administration"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Activity className="h-4 w-4 text-emerald-600" />
                <span>MFA active ({profile.mfaFactor})</span>
              </div>
            </div>

            <form onSubmit={handleGlobalSearchSubmit} className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Recherche globale PJ-XXXXXXXX..."
                aria-label="Recherche globale par identifiant ProxyJob ou nom"
                className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs font-medium focus:bg-white"
              />
            </form>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {section === "dashboard" && (
            <AdminDashboardView
              profile={profile}
              onNavigateTab={(t) => selectSection(t)}
            />
          )}
          {section === "notifications" && (
            <AdminNotificationsView
              onNavigateTab={(t) => selectSection(t)}
              onUnreadChange={setUnreadAlerts}
            />
          )}
          {section === "users" && (
            <AdminUsersView
              profile={profile}
              initialQuery={usersQuery}
              onRequireReauth={triggerReauth}
            />
          )}
          {section === "reports" && <AdminReportsView profile={profile} />}
          {section === "feedback" && <AdminFeedbackView profile={profile} />}
          {section === "offers" && <AdminOffersView profile={profile} />}
          {section === "finance" && (
            <AdminFinanceView profile={profile} onRequireReauth={triggerReauth} />
          )}
          {section === "config" && (
            <AdminConfigView profile={profile} onRequireReauth={triggerReauth} />
          )}
          {section === "admins" && (
            <AdminTeamView profile={profile} onRequireReauth={triggerReauth} />
          )}
          {section === "audit" && <AdminAuditView />}
          {section === "security" && (
            <AdminSecurityView
              profile={profile}
              onRequireReauth={triggerReauth}
              onLogout={logout}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const handleVerified = useCallback(() => {
    // Etat géré directement par le render-prop ci-dessous
  }, []);

  return (
    <AdminAuthGate onVerified={handleVerified}>
      {(profile, { triggerReauth, logout }) => (
        <AdminBackofficeShell
          profile={profile}
          triggerReauth={triggerReauth}
          logout={logout}
        />
      )}
    </AdminAuthGate>
  );
}
