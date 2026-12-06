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
import { clearStoredLocation, syncLocationFromUser } from "@/lib/location";
import { subscribePresenceSession } from "@/lib/firebase-service";
import type { MeResponse, Space } from "@/lib/types";
import { Avatar, Spinner } from "@/components/ui";
import {
  ArrowLeftRight,
  Bell,
  Briefcase,
  ClipboardList,
  Heart,
  Home,
  IdCard,
  MessageCircle,
  Search,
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

  // Maintien temps réel du statut En ligne / Hors ligne dans Firebase RTDB
  const uid = me?.user?.id;
  useEffect(() => {
    if (!uid) return;
    return subscribePresenceSession(uid);
  }, [uid]);

  const logout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await Promise.race([
        api("/api/auth/logout", { method: "POST" }).catch(() => {}),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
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

function Shell({ space, title, children }: { space: Space; title?: string; children: ReactNode }) {
  const { me, loading, loggingOut, logout } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!me) {
      router.replace("/auth");
      return;
    }
    if (!me.spaces.includes(space)) {
      const fallback = me.spaces.includes("client") ? "/client" : me.spaces.includes("artisan") ? "/artisan" : "/profil";
      router.replace(fallback);
    }
  }, [loading, me, space, router]);

  if (loading) {
    return (
      <div className="mx-auto min-h-dvh max-w-6xl bg-[#F8FAFC] px-4">
        <Spinner tone={space} />
      </div>
    );
  }
  if (!me || !me.spaces.includes(space)) return null;

  const isClient = space === "client";
  const activeNav = isClient
    ? "bg-client-50 text-client-600 ring-1 ring-client-200/80"
    : "bg-artisan-100 text-slate-900 ring-1 ring-artisan-300/80";
  const activeMobile = isClient ? "text-client-600" : "text-amber-700";
  const fabBg = isClient ? "bg-client-600" : "bg-artisan-500";
  const fabText = isClient ? "text-white" : "text-slate-950";

  const clientDesktopNav = [
    { href: "/client", label: "Accueil", icon: Home },
    { href: "/client/recherche", label: "Trouver", icon: Search },
    { href: "/client/offres", label: "Demandes", icon: ClipboardList },
    { href: "/client/favoris", label: "Favoris", icon: Heart },
  ];
  const artisanDesktopNav = [
    { href: "/artisan", label: "Accueil", icon: Home },
    { href: "/artisan/offres", label: "Missions", icon: Briefcase },
    { href: "/artisan/profil", label: "Profil pro", icon: IdCard },
    { href: "/profil", label: "Compte", icon: UserRound },
  ];

  const clientMobileNav = [
    { href: "/client", label: "Accueil", icon: Home },
    { href: "/messagerie", label: "Messages", icon: MessageCircle },
    { href: "/client/favoris", label: "Favoris", icon: Heart },
    { href: "/profil", label: "Profil", icon: UserRound },
  ];
  const artisanMobileNav = [
    { href: "/artisan", label: "Accueil", icon: Home },
    { href: "/messagerie", label: "Messages", icon: MessageCircle },
    { href: "/artisan/profil", label: "Profil pro", icon: IdCard },
    { href: "/profil", label: "Compte", icon: UserRound },
  ];

  const mobileNav = isClient ? clientMobileNav : artisanMobileNav;
  const desktopNav = isClient ? clientDesktopNav : artisanDesktopNav;
  const fabHref = isClient ? "/client/recherche" : "/artisan/offres";
  const FabIcon = isClient ? Search : Briefcase;

  const otherSpace = isClient ? "artisan" : "client";
  const otherLabel = isClient ? "Jobeur" : "Client";

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-2.5 py-2.5 sm:px-4 sm:py-3">
          <div className="flex shrink-0 items-center gap-1.5 lg:gap-4">
            <Link href={isClient ? "/client" : "/artisan"} className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <img
                src="/images/proxyjob-icon.webp"
                alt="ProxyJob"
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 object-contain"
              />
              <span aria-label="ProxyJob" className="shrink-0 whitespace-nowrap text-[15px] font-extrabold tracking-tight text-slate-900 sm:text-lg">
                Proxy<span className="text-client-600">Job</span>
              </span>
              {title && (
                <span className="hidden whitespace-nowrap text-sm font-semibold text-slate-400 lg:inline">
                  / {title}
                </span>
              )}
            </Link>

            {/* Navigation tablette & desktop */}
            <nav aria-label="Navigation principale" className="hidden shrink-0 items-center gap-0.5 md:flex lg:gap-1">
              {desktopNav.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/client" && item.href !== "/artisan" && item.href !== "/profil" && pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-bold transition-transform duration-150 active:scale-95 lg:gap-2 lg:px-3.5 lg:text-sm ${
                      isActive ? activeNav : "text-slate-500 hover:bg-slate-100/80 hover:text-slate-900"
                    }`}
                  >
                    <item.icon size={15} className="shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {me.spaces.length > 1 && (
              <Link
                href={otherSpace === "client" ? "/client" : "/artisan"}
                className={`flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-extrabold shadow-xs transition-transform duration-150 active:scale-95 lg:gap-1.5 lg:px-3.5 lg:text-sm ${
                  isClient
                    ? "bg-artisan-500 text-slate-950 ring-1 ring-artisan-300 hover:brightness-95"
                    : "bg-client-600 text-white ring-1 ring-client-500 hover:brightness-110"
                }`}
                title={`Basculer en mode ${otherLabel}`}
              >
                <ArrowLeftRight size={13} strokeWidth={2.5} className="shrink-0" />
                {otherLabel}
              </Link>
            )}
            <Link
              href="/notifications"
              aria-label={
                me.counts.notifications > 0
                  ? `Notifications (${me.counts.notifications} non lues)`
                  : "Notifications"
              }
              className="relative flex h-11 w-11 items-center justify-center rounded-2xl text-slate-600 transition-transform hover:bg-slate-100 active:scale-95"
            >
              <Bell size={20} aria-hidden="true" />
              {me.counts.notifications > 0 && (
                <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </Link>
            <Link
              href="/messagerie"
              aria-label={
                me.counts.messages > 0
                  ? `Messages (${me.counts.messages} non lus)`
                  : "Messages"
              }
              className="relative flex h-11 w-11 items-center justify-center rounded-2xl text-slate-600 transition-transform hover:bg-slate-100 active:scale-95"
            >
              <MessageCircle size={20} aria-hidden="true" />
              {me.counts.messages > 0 && (
                <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </Link>
            <Link
              href="/profil"
              aria-label="Mon profil"
              className="flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:bg-slate-100 active:scale-95"
            >
              <Avatar name={me.user.name} src={me.user.avatar} size="sm" tone={space} />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-7">
        {children}
      </main>

      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 pb-2 pt-1">
          {mobileNav.slice(0, 2).map((item) => (
            <NavItem key={item.href} {...item} activeClass={activeMobile} pathname={pathname} />
          ))}
          <div className="flex justify-center">
            <Link
              href={fabHref}
              className={`-mt-7 flex h-14 w-14 items-center justify-center rounded-2xl ${fabBg} ${fabText} shadow-lg ring-4 ring-white transition-transform duration-150 active:scale-95`}
              aria-label={isClient ? "Rechercher un jobeur" : "Voir les demandes"}
            >
              <FabIcon size={24} strokeWidth={2.4} />
            </Link>
          </div>
          {mobileNav.slice(2).map((item) => (
            <NavItem key={item.href} {...item} activeClass={activeMobile} pathname={pathname} />
          ))}
        </div>
      </nav>
    </div>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  activeClass,
  pathname,
}: {
  href: string;
  label: string;
  icon: typeof Home;
  activeClass: string;
  pathname: string;
}) {
  const active = pathname === href || (href !== "/client" && href !== "/artisan" && href !== "/profil" && pathname.startsWith(href));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className="flex min-h-11 flex-col items-center justify-center gap-0.5 py-1"
    >
      <Icon size={21} aria-hidden="true" className={active ? activeClass : "text-slate-400"} />
      <span className={`text-[10px] font-bold ${active ? activeClass : "text-slate-400"}`}>{label}</span>
    </Link>
  );
}

export default function AppShell({
  space,
  title,
  children,
}: {
  space: Space;
  title?: string;
  children: ReactNode;
}) {
  return (
    <SessionProvider>
      <Shell space={space} title={title}>
        {children}
      </Shell>
    </SessionProvider>
  );
}
