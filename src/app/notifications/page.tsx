"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Empty, SkeletonList, Spinner } from "@/components/ui";
import { api } from "@/lib/api-client";
import { CheckCheck } from "lucide-react";

type Notif = {
  id: string;
  type: string;
  content: string;
  link: string;
  read: boolean;
  createdAt: string;
};

const ICONS: Record<string, string> = {
  proposal: "📨",
  offer: "📢",
  review: "⭐",
  completed: "✅",
  system: "🔔",
};

export default function NotificationsPage() {
  return (
    <SessionProvider>
      <NotificationsView />
    </SessionProvider>
  );
}

function NotificationsView() {
  const { me, loading: sessionLoading, refresh } = useSession();
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await api<{ notifications: Notif[] }>("/api/notifications");
    setNotifs(res.notifications);
    setLoading(false);
  }, []);

  const loadOnMount = useRef(load);
  useEffect(() => {
    if (!sessionLoading && !me) {
      window.location.href = "/auth";
      return;
    }
    loadOnMount.current();
  }, [sessionLoading, me]);

  async function readAll() {
    await api("/api/notifications", { method: "POST", body: JSON.stringify({ action: "readAll" }) });
    refresh();
    load();
  }

  if (sessionLoading) return <Spinner />;
  if (!me) return null;

  return (
    <div className="mx-auto min-h-screen max-w-md bg-gray-50">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <BackButton fallbackHref="/client" />
            <p className="text-lg font-extrabold text-gray-900">
              Notifications{" "}
              <span className="ml-1 text-sm font-semibold text-gray-400">
                {notifs.filter((n) => !n.read).length} non lues
              </span>
            </p>
          </div>
          <button type="button" onClick={readAll} className="flex min-h-11 items-center gap-1 rounded-full bg-client-50 px-3.5 py-2 text-xs font-bold text-client-700">
            <CheckCheck size={14} /> Tout lire
          </button>
        </div>
      </header>
      <main className="px-4 py-4">
        {loading ? (
          <SkeletonList />
        ) : notifs.length === 0 ? (
          <Empty icon="🔕" title="Aucune notification" text="Les nouvelles activités apparaîtront ici." />
        ) : (
          <div className="space-y-2">
            {notifs.map((n) => (
              <Link
                key={n.id}
                href={n.link || "/notifications"}
                className={`flex items-start gap-3 rounded-2xl border p-3.5 transition active:scale-[0.98] ${
                  n.read ? "border-gray-100 bg-white" : "border-client-200 bg-client-50"
                }`}
              >
                <span className="text-xl">{ICONS[n.type] ?? "🔔"}</span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm leading-relaxed ${n.read ? "text-gray-600" : "font-semibold text-gray-900"}`}>
                    {n.content}
                  </p>
                  <p className="mt-0.5 text-[11px] text-gray-400">
                    {new Date(n.createdAt).toLocaleString("fr-FR", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                {!n.read && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-client-600" />}
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
