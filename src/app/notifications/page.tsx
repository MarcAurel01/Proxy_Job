"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Empty, SkeletonList, Spinner } from "@/components/ui";
import { api, peekApi } from "@/lib/api-client";
import { Bell, BellOff, CheckCheck, CheckCircle2, Mail, Megaphone, Star, type LucideIcon } from "lucide-react";

type Notif = {
  id: string;
  type: string;
  content: string;
  link: string;
  read: boolean;
  createdAt: string;
};

const ICON_MAP: Record<string, { icon: LucideIcon; cls: string }> = {
  proposal: { icon: Mail, cls: "bg-client-50 text-client-600" },
  offer: { icon: Megaphone, cls: "bg-artisan-100 text-amber-800" },
  review: { icon: Star, cls: "bg-amber-50 text-amber-600" },
  completed: { icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-600" },
  system: { icon: Bell, cls: "bg-slate-100 text-slate-600" },
};

export default function NotificationsPage() {
  return (
    <SessionProvider>
      <NotificationsView />
    </SessionProvider>
  );
}

function NotificationsView() {
  const router = useRouter();
  const { me, loading: sessionLoading, refresh } = useSession();
  const initial = peekApi<{ notifications: Notif[] }>("/api/notifications");
  const [notifs, setNotifs] = useState<Notif[]>(() => initial?.notifications ?? []);
  const [loading, setLoading] = useState(() => !initial);
  const [loadError, setLoadError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await api<{ notifications: Notif[] }>("/api/notifications");
      setNotifs(res.notifications);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger vos notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionLoading) return;
    if (!me) {
      router.replace("/auth");
      return;
    }
    load();
  }, [sessionLoading, me, router, load]);

  async function readAll() {
    if (markingAll) return;
    setMarkingAll(true);
    setLoadError("");
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ action: "readAll" }) });
      await Promise.all([refresh(), load()]);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de tout marquer comme lu.");
    } finally {
      setMarkingAll(false);
    }
  }

  if (sessionLoading) return <Spinner />;
  if (!me) return null;

  const unreadCount = notifs.filter((n) => !n.read).length;

  return (
    <div className="min-h-dvh bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BackButton fallbackHref={me.spaces.includes("client") ? "/client" : "/artisan"} />
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Notifications</h1>
              <p className="text-xs font-semibold text-slate-400">
                {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={readAll}
            disabled={markingAll || unreadCount === 0}
            className="flex min-h-11 items-center gap-1.5 rounded-2xl bg-client-50 px-3.5 py-2 text-xs font-bold text-client-700 ring-1 ring-client-200/70 transition-transform active:scale-95 disabled:opacity-50"
          >
            <CheckCheck size={15} aria-hidden="true" />
            {markingAll ? "En cours…" : "Tout lire"}
          </button>
        </div>
      </header>
      <main id="main-content" className="animate-pj-fade mx-auto max-w-3xl space-y-3 px-4 py-5 sm:px-6">
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            <span>{loadError}</span>
            <button type="button" onClick={load} className="min-h-10 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-200">
              Réessayer
            </button>
          </div>
        )}

        {loading ? (
          <SkeletonList count={4} />
        ) : notifs.length === 0 ? (
          <Empty icon={BellOff} title="Aucune notification" text="Les nouvelles activités apparaîtront ici." />
        ) : (
          <div className="space-y-2.5">
            {notifs.map((n) => {
              const meta = ICON_MAP[n.type] ?? ICON_MAP.system;
              const Icon = meta.icon;
              return (
                <Link
                  key={n.id}
                  href={n.link || "/notifications"}
                  className={`flex items-start gap-3.5 rounded-3xl border p-4 shadow-xs transition-transform active:scale-[0.99] ${
                    n.read ? "border-slate-200/80 bg-white" : "border-client-200 bg-client-50/70"
                  }`}
                >
                  <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.cls}`}>
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm leading-relaxed ${n.read ? "text-slate-600" : "font-bold text-slate-900"}`}>
                      {n.content}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-slate-400">
                      {new Date(n.createdAt).toLocaleString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  {!n.read && (
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-client-600">
                      <span className="sr-only">Non lue</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
