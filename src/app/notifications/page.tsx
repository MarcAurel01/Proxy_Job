"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Empty, SkeletonList } from "@/components/ui";
import { api, cacheMe, peekApi } from "@/lib/api-client";
import { sanitizeInternalPath } from "@/lib/validation";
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
  const [recentlyReadIds, setRecentlyReadIds] = useState<Set<string>>(() => new Set());
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoadError("");
    try {
      const res = await api<{ notifications: Notif[] }>("/api/notifications");
      if (reqId !== reqIdRef.current) return;
      const unreadIds = res.notifications.filter((n) => !n.read).map((n) => n.id);
      if (unreadIds.length > 0) {
        setRecentlyReadIds((prev) => {
          const next = new Set(prev);
          unreadIds.forEach((id) => next.add(id));
          return next;
        });
        setNotifs(res.notifications.map((n) => ({ ...n, read: true })));
        if (me) {
          cacheMe({ ...me, counts: { ...me.counts, notifications: 0 } });
        }
        await api("/api/notifications", {
          method: "POST",
          body: JSON.stringify({ action: "readAll" }),
        }).catch(() => {
          if (reqId !== reqIdRef.current) return;
          setNotifs(res.notifications);
          if (me) cacheMe(me);
          setLoadError("Impossible de marquer certaines notifications comme lues. Réessayez.");
        });
        void refresh();
      } else {
        setNotifs(res.notifications);
      }
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setLoadError((e as Error).message || "Impossible de charger vos notifications.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [me, refresh]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!me || me.emailVerificationRequired) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLoading, me?.user?.id, me?.emailVerificationRequired, router]);

  function markOneRead(notifId: string) {
    const previous = notifs;
    setNotifs((prev) => prev.map((x) => (x.id === notifId ? { ...x, read: true } : x)));
    setRecentlyReadIds((prev) => {
      if (!prev.has(notifId)) return prev;
      const next = new Set(prev);
      next.delete(notifId);
      return next;
    });
    if (me && me.counts.notifications > 0) {
      cacheMe({
        ...me,
        counts: { ...me.counts, notifications: Math.max(0, me.counts.notifications - 1) },
      });
    }
    void api("/api/notifications", {
      method: "POST",
      body: JSON.stringify({ action: "readOne", id: notifId }),
    })
      .then(() => refresh())
      .catch(() => {
        setNotifs(previous);
        if (me) cacheMe(me);
      });
  }

  async function readAll() {
    if (markingAll) return;
    setMarkingAll(true);
    setLoadError("");
    const previous = notifs;
    setRecentlyReadIds(new Set());
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    if (me) {
      cacheMe({ ...me, counts: { ...me.counts, notifications: 0 } });
    }
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ action: "readAll" }) });
      await Promise.all([refresh(), load()]);
    } catch (e) {
      setNotifs(previous);
      if (me) cacheMe(me);
      setLoadError((e as Error).message || "Impossible de tout marquer comme lu.");
    } finally {
      setMarkingAll(false);
    }
  }

  if (sessionLoading) {
    return (
      <div className="min-h-dvh bg-[var(--surface-canvas)]">
        <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
            <div className="pj-skeleton h-9 w-40 rounded-2xl" />
            <div className="pj-skeleton h-11 w-24 rounded-2xl" />
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
          <SkeletonList count={4} />
        </main>
      </div>
    );
  }
  if (!me || me.emailVerificationRequired) return null;

  const unreadCount = notifs.filter((n) => !n.read).length;

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <BackButton fallbackHref={me.spaces.includes("client") ? "/client" : "/artisan"} />
            <div className="min-w-0">
              <h1 className="font-display truncate text-lg font-bold tracking-tight text-slate-900">Notifications</h1>
              <p className="text-xs font-semibold text-slate-600">
                {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={readAll}
            disabled={markingAll || unreadCount === 0}
            className="pj-btn min-h-11 shrink-0 rounded-2xl bg-client-50 px-3.5 py-2 text-xs font-semibold text-client-700 ring-1 ring-client-200/80 hover:bg-client-100 disabled:opacity-50"
          >
            <CheckCheck size={15} aria-hidden="true" />
            {markingAll ? "En cours…" : "Tout lire"}
          </button>
        </div>
      </header>
      <main id="main-content" className="animate-pj-fade mx-auto max-w-3xl space-y-3 px-4 py-5 pb-16 sm:px-6">
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              className="pj-btn min-h-11 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50/40"
            >
              Réessayer
            </button>
          </div>
        )}

        {loading ? (
          <SkeletonList count={4} />
        ) : loadError && notifs.length === 0 ? (
          <Empty
            icon={BellOff}
            title="Chargement interrompu"
            text="Appuyez sur Réessayer ci-dessus pour charger vos notifications."
          />
        ) : notifs.length === 0 ? (
          <Empty icon={BellOff} title="Aucune notification" text="Les nouvelles activités apparaîtront ici." />
        ) : (
          <div className="space-y-2.5">
            {notifs.map((n) => {
              const meta = ICON_MAP[n.type] ?? ICON_MAP.system;
              const Icon = meta.icon;
              const isJustRead = recentlyReadIds.has(n.id);
              const isUnread = !n.read;
              return (
                <Link
                  key={n.id}
                  href={sanitizeInternalPath(n.link, "/notifications")}
                  onClick={() => markOneRead(n.id)}
                  className={`soft-card-hover flex items-start gap-3.5 rounded-3xl border p-4 ${
                    isUnread ? "border-client-200 bg-client-50/75" : "border-slate-200/80 bg-white"
                  }`}
                >
                  <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.cls}`}>
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`text-sm leading-relaxed ${isUnread ? "font-semibold text-slate-900" : "text-slate-600"}`}>
                        {n.content}
                      </p>
                      {isJustRead && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                          Lue
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-slate-500">
                      {new Date(n.createdAt).toLocaleString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  {isUnread && (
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
