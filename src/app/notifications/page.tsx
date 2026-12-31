"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import { Empty, SkeletonList } from "@/components/ui";
import { api, cacheMe, peekApi } from "@/lib/api-client";
import {
  getNotificationPermissionState,
  isDeviceNotificationsEnabled,
  requestPhoneNotificationPermission,
  setDeviceNotificationsPref,
  showDeviceNotification,
  type NotificationPermissionState,
} from "@/lib/push-notifications";
import { sanitizeInternalPath } from "@/lib/validation";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Mail,
  Megaphone,
  MessageCircle,
  Smartphone,
  Star,
  type LucideIcon,
} from "lucide-react";

type Notif = {
  id: string;
  type: string;
  content: string;
  link: string;
  read: boolean;
  createdAt: string;
};

const ICON_MAP: Record<string, { icon: LucideIcon; cls: string }> = {
  message: { icon: MessageCircle, cls: "bg-client-50 text-client-700" },
  proposal: { icon: Mail, cls: "bg-client-50 text-client-600" },
  offer: { icon: Megaphone, cls: "bg-artisan-100 text-amber-800" },
  review: { icon: Star, cls: "bg-amber-50 text-amber-600" },
  completed: { icon: CheckCircle2, cls: "bg-emerald-50 text-emerald-600" },
  system: { icon: Bell, cls: "bg-slate-100 text-slate-600" },
};

export default function NotificationsPage() {
  return (
    <AppShell space="client" allowAnySpace hideHeader title="Notifications">
      <NotificationsView />
    </AppShell>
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
  const [permState, setPermState] = useState<NotificationPermissionState>("default");
  const [deviceEnabled, setDeviceEnabled] = useState(false);
  const [permBusy, setPermBusy] = useState(false);
  const [permFeedback, setPermFeedback] = useState("");
  const reqIdRef = useRef(0);

  useEffect(() => {
    setPermState(getNotificationPermissionState());
    setDeviceEnabled(isDeviceNotificationsEnabled());
  }, []);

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
    const onLiveUpdate = () => {
      void load();
    };
    window.addEventListener("pj:notifications-updated", onLiveUpdate);
    return () => window.removeEventListener("pj:notifications-updated", onLiveUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionLoading, me?.user?.id, me?.emailVerificationRequired, router]);

  async function enableDeviceAlerts() {
    if (permBusy) return;
    setPermBusy(true);
    setPermFeedback("");
    try {
      const next = await requestPhoneNotificationPermission();
      setPermState(next);
      const enabled = next === "granted";
      setDeviceEnabled(enabled);
      if (enabled) {
        setPermFeedback("Notifications activées sur cet appareil !");
        await showDeviceNotification({
          title: "ProxyJob",
          body: "Les alertes s'afficheront désormais ici dans votre barre de notification.",
          link: "/notifications",
          tag: "pj-notif-welcome-test",
        });
      } else if (next === "denied") {
        setPermFeedback("Autorisation bloquée dans les réglages du navigateur.");
      }
    } finally {
      setPermBusy(false);
    }
  }

  function toggleDeviceAlerts() {
    const next = !deviceEnabled;
    setDeviceNotificationsPref(next);
    setDeviceEnabled(next);
    setPermFeedback(
      next ? "Alertes sur cet appareil réactivées." : "Alertes sur cet appareil mises en pause."
    );
  }

  async function sendTestDeviceAlert() {
    const ok = await showDeviceNotification({
      title: "Test ProxyJob",
      body: "Parfait ! Vos notifications s'affichent bien sur cet appareil.",
      link: "/notifications",
      tag: `pj-test-${Date.now()}`,
    });
    setPermFeedback(
      ok
        ? "Notification de test envoyée dans votre barre système."
        : "Impossible d'afficher la notification système sur ce navigateur."
    );
  }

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
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="pj-skeleton h-9 w-40 rounded-2xl" />
          <div className="pj-skeleton h-11 w-24 rounded-2xl" />
        </div>
        <SkeletonList count={4} />
      </div>
    );
  }
  if (!me || me.emailVerificationRequired) return null;

  const unreadCount = notifs.filter((n) => !n.read).length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeroHeader
        title="Notifications"
        subtitle="Restez informé de vos demandes, propositions et validations"
        icon={Bell}
        tone="client"
        backHref={me.spaces.includes("client") ? "/client" : "/artisan"}
        badge={
          unreadCount > 0 ? (
            <span className="rounded-full bg-artisan-500 px-2.5 py-0.5 text-[11px] font-semibold text-slate-950 shadow-2xs tabular-nums">
              {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
            </span>
          ) : null
        }
        right={
          <button
            type="button"
            onClick={readAll}
            disabled={markingAll || unreadCount === 0}
            className="pj-btn min-h-11 shrink-0 rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs hover:bg-white/25 disabled:opacity-45"
          >
            <CheckCheck size={15} aria-hidden="true" />
            <span className="hidden sm:inline">{markingAll ? "En cours…" : "Tout lire"}</span>
          </button>
        }
      />
      <div className="space-y-3">
        {permState !== "unsupported" && (
          <section
            aria-label="Notifications sur l'appareil"
            className="soft-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                  deviceEnabled
                    ? "bg-emerald-50 text-emerald-700"
                    : permState === "denied"
                      ? "bg-red-50 text-red-600"
                      : "bg-client-50 text-client-600"
                }`}
              >
                {deviceEnabled ? <BellRing size={18} /> : <Smartphone size={18} />}
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-slate-900">
                  Barre de notification du téléphone &amp; PC
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  {deviceEnabled
                    ? "Actif : les nouveaux messages, missions, validations et changements de compte s'affichent dans votre barre de notification tant que ProxyJob est ouvert ou en arrière-plan."
                    : permState === "denied"
                      ? "Les notifications sont bloquées par votre navigateur. Autorisez-les dans les paramètres du site pour les recevoir sur votre appareil."
                      : "Recevez vos nouveaux messages, missions et alertes de sécurité directement dans la barre de notification de votre téléphone."}
                </p>
                {permFeedback && (
                  <p role="status" className="mt-1.5 text-xs font-semibold text-client-700">
                    {permFeedback}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {permState !== "granted" ? (
                <button
                  type="button"
                  disabled={permBusy || permState === "denied"}
                  onClick={() => void enableDeviceAlerts()}
                  className="pj-btn min-h-11 rounded-2xl bg-client-600 px-4 py-2 text-xs font-semibold text-white hover:bg-client-700 disabled:opacity-50"
                >
                  {permBusy ? "Activation…" : "Activer"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void sendTestDeviceAlert()}
                    className="pj-btn min-h-11 rounded-2xl border border-client-200 bg-client-50 px-3.5 py-2 text-xs font-semibold text-client-700 hover:bg-client-100"
                  >
                    Tester
                  </button>
                  <button
                    type="button"
                    onClick={toggleDeviceAlerts}
                    className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {deviceEnabled ? "Désactiver" : "Réactiver"}
                  </button>
                </>
              )}
            </div>
          </section>
        )}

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
      </div>
    </div>
  );
}
