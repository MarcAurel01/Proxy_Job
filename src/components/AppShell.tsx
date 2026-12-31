"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  api,
  clearToken,
  captureUrlToken,
  cacheMe,
  getCachedMe,
  getMemoryMe,
  clearCachedMe,
} from "@/lib/api-client";
import { collection, doc, getDoc, limit, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { clearStoredLocation, syncLocationFromUser } from "@/lib/location";
import { subscribePresenceSession, triggerWelcomeOnce } from "@/lib/firebase-service";
import {
  getNotifTitleForType,
  registerAppServiceWorker,
  showDeviceNotification,
} from "@/lib/push-notifications";
import type { MeResponse, Space } from "@/lib/types";
import { Avatar, SkeletonAppLayout } from "@/components/ui";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Briefcase,
  ChevronRight,
  ClipboardList,
  Heart,
  Home,
  IdCard,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";

const SessionContext = createContext<{
  me: MeResponse | null;
  loading: boolean;
  loggingOut: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}>({
  me: null,
  loading: true,
  loggingOut: false,
  refresh: async () => {},
  logout: async () => {},
});

export function useSession() {
  return useContext(SessionContext);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Utilise uniquement memoryMe à l'init pour éviter tout décalage SSR/hydratation
  // tout en rendant instantanément (0 ms) toutes les navigations entre pages.
  const initialMemory = getMemoryMe();
  const [me, setMe] = useState<MeResponse | null>(() => initialMemory);
  const [loading, setLoading] = useState(() => !initialMemory);
  const [loggingOut, setLoggingOut] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api<MeResponse>("/api/auth/me");
      if (data.emailVerificationRequired) {
        clearCachedMe();
        setMe(data);
        if (
          typeof window !== "undefined" &&
          !["/auth", "/bienvenue", "/securite", "/aide"].includes(window.location.pathname)
        ) {
          window.location.replace("/auth?verify=1");
        }
        return;
      }
      setMe(data);
      cacheMe(data);
      syncLocationFromUser(data.user);
    } catch (e) {
      const msg = (e as Error)?.message;
      if (msg === "Non connecté") {
        setMe(null);
        clearCachedMe();
      } else {
        const cached = getCachedMe();
        setMe(cached ?? null);
        if (!cached) clearCachedMe();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    captureUrlToken();
    const cached = getCachedMe();
    if (cached && loading) {
      setMe(cached);
      setLoading(false);
    }
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  // Maintien temps réel du statut En ligne / Hors ligne + message de bienvenue unique
  const presenceUid = me && !me.emailVerificationRequired ? me.user?.id : undefined;
  useEffect(() => {
    if (!presenceUid) return;
    void registerAppServiceWorker();
    void triggerWelcomeOnce();
    const unsubPresence = subscribePresenceSession(presenceUid);

    let initialLoaded = false;
    const seenIds = new Set<string>();
    const notifQ = query(
      collection(firestore, "notifications"),
      where("userId", "==", presenceUid),
      limit(50)
    );
    const unsubNotifs = onSnapshot(
      notifQ,
      (snap) => {
        let unreadCount = 0;
        const freshUnread: Array<{ id: string; type: string; content: string; link: string }> = [];
        snap.docs.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          if (data.read !== true) unreadCount += 1;
          if (!initialLoaded) {
            seenIds.add(d.id);
          } else if (!seenIds.has(d.id)) {
            seenIds.add(d.id);
            if (data.read !== true && typeof data.content === "string" && data.content.trim()) {
              freshUnread.push({
                id: d.id,
                type: typeof data.type === "string" ? data.type : "system",
                content: data.content,
                link: typeof data.link === "string" ? data.link : "/notifications",
              });
            }
          }
        });

        setMe((prev) => {
          if (!prev || prev.counts.notifications === unreadCount) return prev;
          const next = {
            ...prev,
            counts: { ...prev.counts, notifications: unreadCount },
          };
          cacheMe(next);
          return next;
        });

        if (initialLoaded) {
          window.dispatchEvent(new CustomEvent("pj:notifications-updated"));
          freshUnread.slice(0, 3).forEach((n) => {
            void showDeviceNotification({
              title: getNotifTitleForType(n.type),
              body: n.content,
              link: n.link,
              tag: `pj-notif-${n.id}`,
            });
          });
        } else {
          initialLoaded = true;
        }
      },
      () => {
        // Erreur temps réel non bloquante (le chargement standard via refresh() reste actif)
      }
    );

    return () => {
      unsubPresence();
      unsubNotifs();
    };
  }, [presenceUid]);

  const logout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    } finally {
      clearToken();
      clearCachedMe();
      clearStoredLocation();
      window.location.replace("/auth");
    }
  }, [loggingOut]);

  return (
    <SessionContext.Provider value={{ me, loading, loggingOut, refresh, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

type NavDef = {
  href: string;
  label: string;
  shortLabel?: string;
  icon: typeof Home;
  badge?: number;
};

function isNavActive(pathname: string, href: string): boolean {
  return (
    pathname === href ||
    (href !== "/client" &&
      href !== "/artisan" &&
      href !== "/profil" &&
      pathname.startsWith(href))
  );
}

function Shell({
  space,
  title,
  allowAnySpace = false,
  hideHeader = false,
  hideMobileNav = false,
  fullHeight = false,
  children,
}: {
  space: Space;
  title?: string;
  allowAnySpace?: boolean;
  hideHeader?: boolean;
  hideMobileNav?: boolean;
  fullHeight?: boolean;
  children: ReactNode;
}) {
  const { me, loading, logout } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [publicCfg, setPublicCfg] = useState<{
    maintenanceMode?: boolean;
    globalAnnouncement?: string;
  } | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    getDoc(doc(firestore, "appConfig", "public"))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data() as Record<string, unknown>;
        setPublicCfg({
          maintenanceMode: d.maintenanceMode === true,
          globalAnnouncement: typeof d.globalAnnouncement === "string" ? d.globalAnnouncement.trim() : "",
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const resolvedSpace: Space =
    allowAnySpace && me && !me.spaces.includes(space)
      ? me.spaces.includes("artisan")
        ? "artisan"
        : "client"
      : space;

  useEffect(() => {
    if (loading) return;
    if (!me || me.emailVerificationRequired) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
      return;
    }
    if (!allowAnySpace && !me.spaces.includes(space)) {
      const fallback = me.spaces.includes("client")
        ? "/client"
        : me.spaces.includes("artisan")
          ? "/artisan"
          : "/profil";
      router.replace(fallback);
    }
  }, [loading, me, space, allowAnySpace, router]);

  if (loading) {
    return <SkeletonAppLayout tone={space} />;
  }
  if (!me || me.emailVerificationRequired || (!allowAnySpace && !me.spaces.includes(space))) return null;

  if (publicCfg?.maintenanceMode && !me.isAdmin) {
    return (
      <main id="main-content" className="flex min-h-dvh items-center justify-center bg-[var(--surface-canvas)] p-6">
        <div className="soft-card max-w-md space-y-4 p-7 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
            <AlertTriangle size={24} aria-hidden="true" />
          </span>
          <h1 className="font-display text-xl font-bold text-slate-900">Maintenance en cours</h1>
          <p className="text-sm leading-relaxed text-slate-600">
            ProxyJob effectue actuellement une opération technique pour améliorer le service. Merci de réessayer dans quelques instants.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pj-btn min-h-11 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700"
            >
              Déconnexion
            </button>
          </div>
        </div>
      </main>
    );
  }

  const isClient = resolvedSpace === "client";
  const otherSpace = isClient ? "artisan" : "client";
  const otherLabel = isClient ? "Jobeur" : "Client";
  const homeHref = isClient ? "/client" : "/artisan";

  const activeNavCls = isClient
    ? "bg-client-50 text-client-700 ring-1 ring-client-200/80 shadow-xs"
    : "bg-artisan-100/90 text-slate-950 ring-1 ring-artisan-300/80 shadow-xs";
  const activeBarCls = isClient ? "bg-client-600" : "bg-artisan-500";
  const activeMobileCls = isClient ? "text-client-600" : "text-amber-700";
  const fabCls = isClient
    ? "bg-client-600 text-white shadow-[var(--shadow-float)]"
    : "bg-artisan-500 text-slate-950 shadow-[var(--shadow-float-artisan)]";

  const clientMainNav: NavDef[] = [
    { href: "/client", label: "Accueil", icon: Home },
    { href: "/client/recherche", label: "Trouver un jobeur", shortLabel: "Recherche", icon: Search },
    { href: "/client/offres", label: "Mes demandes", shortLabel: "Demandes", icon: ClipboardList },
    { href: "/client/favoris", label: "Favoris", icon: Heart },
  ];
  const artisanMainNav: NavDef[] = [
    { href: "/artisan", label: "Accueil", icon: Home },
    { href: "/artisan/offres", label: "Missions", icon: Briefcase },
    { href: "/artisan/profil", label: "Profil pro", icon: IdCard },
    { href: "/profil", label: "Mon compte", shortLabel: "Compte", icon: UserRound },
  ];

  const mainNav = isClient ? clientMainNav : artisanMainNav;
  const sidebarExtraNav: NavDef[] = [
    {
      href: "/messagerie",
      label: "Messagerie",
      icon: MessageCircle,
      badge: me.counts.messages,
    },
    {
      href: "/notifications",
      label: "Notifications",
      icon: Bell,
      badge: me.counts.notifications,
    },
  ];

  const clientMobileNav: NavDef[] = [
    { href: "/client", label: "Accueil", icon: Home },
    { href: "/messagerie", label: "Messages", icon: MessageCircle, badge: me.counts.messages },
    { href: "/client/favoris", label: "Favoris", icon: Heart },
    { href: "/profil", label: "Compte", icon: UserRound },
  ];
  const artisanMobileNav: NavDef[] = [
    { href: "/artisan", label: "Accueil", icon: Home },
    { href: "/messagerie", label: "Messages", icon: MessageCircle, badge: me.counts.messages },
    { href: "/artisan/profil", label: "Profil pro", icon: IdCard },
    { href: "/profil", label: "Compte", icon: UserRound },
  ];

  const mobileNav = isClient ? clientMobileNav : artisanMobileNav;
  const fabHref = isClient ? "/client/recherche" : "/artisan/offres";
  const FabIcon = isClient ? Search : Briefcase;

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[var(--surface-canvas)]">
      {/* ── Sidebar Desktop Fixe (Clean & Soft UI) ── */}
      <aside
        aria-label="Menu latéral principal"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white/95 lg:backdrop-blur-md"
        style={{ boxShadow: "var(--shadow-soft)" }}
      >
        {/* Identité marque & mode actif */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <Link href={homeHref} className="group flex items-center gap-2.5">
            <img
              src="/images/proxyjob-icon.webp"
              alt="ProxyJob"
              width={34}
              height={34}
              className="h-8.5 w-8.5 shrink-0 object-contain transition-transform duration-200 ease-in-out group-hover:scale-105"
            />
            <div>
              <span className="font-display block text-lg font-bold tracking-tight text-slate-900">
                Proxy<span className="text-client-600">Job</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  isClient
                    ? "bg-client-50 text-client-700"
                    : "bg-artisan-100 text-amber-900"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isClient ? "bg-client-600" : "bg-artisan-500"
                  }`}
                />
                Espace {isClient ? "Client" : "Jobeur"}
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation verticale */}
        <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3.5 py-4">
          {me.spaces.length > 1 && (
            <Link
              href={otherSpace === "client" ? "/client" : "/artisan"}
              className={`pj-interactive group flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
                isClient
                  ? "border-artisan-300/90 bg-artisan-50 text-slate-950 hover:bg-artisan-100"
                  : "border-client-200 bg-client-50 text-client-700 hover:bg-client-100/70"
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                    isClient
                      ? "bg-artisan-500 text-slate-950"
                      : "bg-client-600 text-white"
                  }`}
                >
                  <ArrowLeftRight
                    size={14}
                    strokeWidth={2.5}
                    className="transition-transform duration-200 group-hover:rotate-180"
                    aria-hidden="true"
                  />
                </span>
                <span>Passer en {otherLabel}</span>
              </span>
              <ChevronRight size={14} className="opacity-60 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          )}

          <nav aria-label="Navigation principale" className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Menu principal
            </p>
            {mainNav.map((item) => {
              const active = isNavActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`group relative flex min-h-11 items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-all duration-200 ease-in-out hover:-translate-y-0.5 active:scale-[0.98] ${
                    active
                      ? activeNavCls
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${activeBarCls}`}
                    />
                  )}
                  <item.icon
                    size={17}
                    aria-hidden="true"
                    className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      active
                        ? isClient
                          ? "text-client-600"
                          : "text-amber-700"
                        : "text-slate-500 group-hover:text-slate-700"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="space-y-1 border-t border-slate-100 pt-3">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Communication
            </p>
            {sidebarExtraNav.map((item) => {
              const active = isNavActive(pathname, item.href);
              const unread = item.badge ?? 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={unread > 0 ? `${item.label} (${unread} non lus)` : item.label}
                  className={`group relative flex min-h-11 items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-[transform,color,background-color] duration-200 ease-in-out hover:-translate-y-0.5 active:scale-[0.98] ${
                    active
                      ? activeNavCls
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full ${activeBarCls}`}
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-3">
                    <item.icon
                      size={17}
                      aria-hidden="true"
                      className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                        active
                          ? isClient
                            ? "text-client-600"
                            : "text-amber-700"
                          : "text-slate-500 group-hover:text-slate-700"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-semibold text-white shadow-2xs">
                      {unread}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Pied de Sidebar : Sécurité & Compte utilisateur */}
        <div className="space-y-2 border-t border-slate-100 p-3.5">
          <Link
            href="/securite"
            className="flex min-h-11 items-center gap-2.5 rounded-2xl border border-emerald-200/70 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-800 transition-[transform,background-color] duration-200 ease-in-out hover:-translate-y-0.5 hover:bg-emerald-50 active:scale-[0.98]"
          >
            <ShieldCheck size={15} className="shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="truncate">Sécurité &amp; conseils</span>
          </Link>

          <Link
            href="/profil"
            className="pj-interactive flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5 hover:bg-white"
          >
            <Avatar name={me.user.name} src={me.user.avatar} size="sm" tone={space} presenceUserId={me.user.id} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900">{me.user.name}</p>
              {me.user.city && (
                <p className="mt-0.5 truncate text-[10px] font-semibold text-slate-500">
                  {me.user.city}
                </p>
              )}
            </div>
            <ChevronRight size={14} className="shrink-0 text-slate-500" aria-hidden="true" />
          </Link>
        </div>
      </aside>

      {/* ── Zone principale (Navbar supérieure + Contenu) ── */}
      <div className={fullHeight ? "flex h-dvh flex-col overflow-hidden lg:pl-64" : "lg:pl-64"}>
        {!hideHeader && (
        <header className="sticky top-0 z-30 border-b border-slate-200/75 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-3 py-2 sm:px-5 lg:px-6 lg:py-3">
            {/* Gauche : Marque sur mobile/tablette, Fil d'Ariane sur Desktop */}
            <div className="flex min-w-0 items-center gap-2 lg:gap-4">
              <Link href={homeHref} className="flex shrink-0 items-center gap-1.5 lg:hidden">
                <img
                  src="/images/proxyjob-icon.webp"
                  alt="ProxyJob"
                  width={28}
                  height={28}
                  className="h-7 w-7 shrink-0 object-contain sm:h-8 sm:w-8"
                />
                <span aria-label="ProxyJob" className="font-display hidden shrink-0 whitespace-nowrap text-sm font-bold tracking-tight text-slate-900 min-[360px]:inline sm:text-base">
                  Proxy<span className="text-client-600">Job</span>
                </span>
              </Link>

              {/* Fil d'Ariane Desktop */}
              <div className="hidden min-w-0 items-center gap-2 lg:flex">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    isClient
                      ? "bg-client-50 text-client-700 ring-1 ring-client-200/70"
                      : "bg-artisan-100 text-amber-900 ring-1 ring-artisan-300/80"
                  }`}
                >
                  {isClient ? "Espace Client" : "Espace Jobeur"}
                </span>
                {title && (
                  <>
                    <span className="text-slate-400" aria-hidden="true">/</span>
                    <span className="font-display truncate text-base font-bold text-slate-900">
                      {title}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Centre (Mobile & Tablette) : Boutons Client et Jobeur centrés */}
            <div className="flex shrink-0 items-center lg:hidden">
              {me.spaces.length > 1 ? (
                <div
                  role="group"
                  aria-label="Basculer entre Client et Jobeur"
                  className="inline-flex min-h-11 items-center rounded-full border border-slate-200/85 bg-slate-100/90 p-0.5 shadow-2xs"
                >
                  <Link
                    href="/client"
                    aria-current={isClient ? "page" : undefined}
                    className={`flex min-h-11 items-center justify-center whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition-[color,background-color,transform] duration-200 ease-in-out active:scale-95 sm:px-3.5 sm:text-xs ${
                      isClient
                        ? "bg-client-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Client
                  </Link>
                  <Link
                    href="/artisan"
                    aria-current={!isClient ? "page" : undefined}
                    className={`flex min-h-11 items-center justify-center whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition-[color,background-color,transform] duration-200 ease-in-out active:scale-95 sm:px-3.5 sm:text-xs ${
                      !isClient
                        ? "bg-artisan-500 text-slate-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Jobeur
                  </Link>
                </div>
              ) : (
                <Link
                  href={isClient ? "/devenir-artisan" : "/profil"}
                  title={isClient ? "Activer aussi l'espace Jobeur" : "Espace Jobeur"}
                  className={`flex min-h-11 items-center justify-center whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold shadow-2xs transition-all duration-200 active:scale-95 sm:text-xs ${
                    isClient
                      ? "bg-client-50 text-client-700 ring-1 ring-client-200/80"
                      : "bg-artisan-100 text-amber-900 ring-1 ring-artisan-300/80"
                  }`}
                >
                  {isClient ? "Client" : "Jobeur"}
                </Link>
              )}
            </div>

            {/* Droite : Actions rapides, Localisation, Notifications & Profil */}
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
              {/* Pilule localisation (Desktop) */}
              <Link
                href="/profil"
                className="hidden min-h-11 items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-xs font-semibold text-slate-600 transition-[transform,border-color,background-color,color] duration-200 ease-in-out hover:-translate-y-0.5 hover:border-client-200 hover:bg-white hover:text-slate-900 xl:inline-flex"
                title="Gérer ma localisation"
              >
                <MapPin
                  size={13}
                  aria-hidden="true"
                  className={isClient ? "text-client-600" : "text-amber-600"}
                />
                <span className="max-w-[10rem] truncate xl:max-w-[14rem]">
                  {me.user.city || "Définir ma zone"}
                </span>
              </Link>

              {/* CTA contextuel rapide Desktop */}
              <Link
                href={isClient ? "/client/offres?new=1" : "/artisan/offres"}
                className={`pj-btn hidden rounded-2xl px-3.5 py-2 text-xs font-semibold lg:inline-flex ${
                  isClient
                    ? "bg-client-600 text-white hover:bg-client-700"
                    : "bg-artisan-500 text-slate-950 hover:brightness-95"
                }`}
              >
                {isClient ? (
                  <>
                    <Plus size={14} aria-hidden="true" /> Publier une demande
                  </>
                ) : (
                  <>
                    <Briefcase size={14} aria-hidden="true" /> Voir les missions
                  </>
                )}
              </Link>

              <Link
                href="/notifications"
                aria-label={
                  me.counts.notifications > 0
                    ? `Notifications (${me.counts.notifications} non lues)`
                    : "Notifications"
                }
                className="relative flex h-11 w-11 items-center justify-center rounded-2xl text-slate-600 transition-all duration-200 ease-in-out hover:-translate-y-0.5 hover:bg-slate-100 hover:text-slate-900 active:scale-95"
              >
                <Bell size={20} aria-hidden="true" />
                {me.counts.notifications > 0 && (
                  <span className="animate-pj-pop absolute right-2 top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-semibold text-white ring-2 ring-white">
                    {me.counts.notifications > 9 ? "9+" : me.counts.notifications}
                  </span>
                )}
              </Link>

              <Link
                href="/profil"
                aria-label="Mon profil"
                className="flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200 ease-in-out hover:-translate-y-0.5 hover:bg-slate-100 active:scale-95"
              >
                <Avatar name={me.user.name} src={me.user.avatar} size="sm" tone={space} presenceUserId={me.user.id} />
              </Link>
            </div>
          </div>

          {/* Barre secondaire Tablette (md..lg) sans collision avec logo/switch/actions */}
          <nav
            aria-label="Navigation tablette"
            className="no-scrollbar hidden items-center justify-center gap-1 overflow-x-auto border-t border-slate-100/90 px-4 py-1.5 md:flex lg:hidden"
          >
            {mainNav.map((item) => {
              const active = isNavActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200 ease-in-out hover:-translate-y-0.5 active:scale-95 ${
                    active ? activeNavCls : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  }`}
                >
                  <item.icon size={14} className="shrink-0" aria-hidden="true" />
                  {item.shortLabel ?? item.label}
                </Link>
              );
            })}
          </nav>
        </header>
        )}

        <main
          id="main-content"
          className={
            fullHeight
              ? "animate-pj-fade mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden p-0 md:px-4 md:py-3"
              : `animate-pj-fade mx-auto w-full max-w-6xl px-4 sm:px-6 ${
                  hideHeader ? "pt-3 lg:pt-6" : "pt-5 lg:pt-7"
                } ${hideMobileNav ? "pb-4 lg:pb-10" : "pb-28 lg:pb-12"}`
          }
        >
          {publicCfg?.globalAnnouncement && !announcementDismissed && (
            <div
              role="status"
              className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-client-200 bg-client-50/90 px-4 py-2.5 text-xs font-semibold text-client-900"
            >
              <span>{publicCfg.globalAnnouncement}</span>
              <button
                type="button"
                onClick={() => setAnnouncementDismissed(true)}
                className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-client-700 hover:bg-white"
              >
                Fermer
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* ── Dock Mobile & Tablette Inférieur (Clean & Soft UI) ── */}
      {!hideMobileNav && (
        <nav
          aria-label="Navigation mobile"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-xl lg:hidden"
          style={{ boxShadow: "var(--shadow-dock)" }}
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            {mobileNav.slice(0, 2).map((item) => (
              <NavItem key={item.href} {...item} activeClass={activeMobileCls} pathname={pathname} />
            ))}
            <div className="flex justify-center">
              <Link
                href={fabHref}
                className={`-mt-7 flex h-14 w-14 items-center justify-center rounded-2xl ${fabCls} ring-4 ring-white transition-all duration-200 ease-in-out hover:-translate-y-0.5 active:scale-95`}
                aria-label={isClient ? "Rechercher un jobeur" : "Voir les demandes"}
              >
                <FabIcon size={24} strokeWidth={2.4} aria-hidden="true" />
              </Link>
            </div>
            {mobileNav.slice(2).map((item) => (
              <NavItem key={item.href} {...item} activeClass={activeMobileCls} pathname={pathname} />
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  badge,
  activeClass,
  pathname,
}: {
  href: string;
  label: string;
  icon: typeof Home;
  badge?: number;
  activeClass: string;
  pathname: string;
}) {
  const active = isNavActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={(badge ?? 0) > 0 ? `${label} (${badge} non lus)` : label}
      className="relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition-[transform,color] duration-200 ease-in-out active:scale-90"
    >
      <span className="relative">
        <Icon size={21} aria-hidden="true" className={active ? activeClass : "text-slate-500"} />
        {(badge ?? 0) > 0 && (
          <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-semibold text-white ring-2 ring-white">
            {badge! > 9 ? "9+" : badge}
          </span>
        )}
      </span>
      <span className={`text-[10px] font-semibold ${active ? activeClass : "text-slate-500"}`}>{label}</span>
    </Link>
  );
}

export default function AppShell({
  space,
  title,
  allowAnySpace = false,
  hideHeader = false,
  hideMobileNav = false,
  fullHeight = false,
  children,
}: {
  space: Space;
  title?: string;
  allowAnySpace?: boolean;
  hideHeader?: boolean;
  hideMobileNav?: boolean;
  fullHeight?: boolean;
  children: ReactNode;
}) {
  return (
    <SessionProvider>
      <Shell
        space={space}
        title={title}
        allowAnySpace={allowAnySpace}
        hideHeader={hideHeader}
        hideMobileNav={hideMobileNav}
        fullHeight={fullHeight}
      >
        {children}
      </Shell>
    </SessionProvider>
  );
}
