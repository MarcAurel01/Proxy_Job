"use client";

import { useEffect, useMemo, useState } from "react";
import { getServerNowMs, subscribeUserPresence, type PresenceState } from "@/lib/firebase-service";

export function formatLastSeen(ts: number): string {
  const diffMin = Math.max(1, Math.round((getServerNowMs() - ts) / 60_000));
  if (diffMin < 60) return `il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `il y a ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  return `il y a ${diffD} j`;
}

export function useUserPresence(userId?: string | null): PresenceState {
  const [state, setState] = useState<PresenceState>({ online: false, lastSeen: null });

  useEffect(() => {
    setState({ online: false, lastSeen: null });
    if (!userId) return;
    return subscribeUserPresence(userId, setState);
  }, [userId]);

  return state;
}

export function useUsersPresenceMap(userIds: string[]): Record<string, PresenceState> {
  const [map, setMap] = useState<Record<string, PresenceState>>({});
  const key = useMemo(
    () => Array.from(new Set(userIds.filter(Boolean))).sort().join("|"),
    [userIds]
  );

  useEffect(() => {
    const ids = key ? key.split("|") : [];
    if (ids.length === 0) {
      setMap({});
      return;
    }
    const unsubs = ids.map((uid) =>
      subscribeUserPresence(uid, (state) => {
        setMap((prev) => {
          const cur = prev[uid];
          if (cur && cur.online === state.online && cur.lastSeen === state.lastSeen) {
            return prev;
          }
          return { ...prev, [uid]: state };
        });
      })
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [key]);

  return map;
}

export function AvatarPresenceDot({
  userId,
  size = "md",
}: {
  userId?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const state = useUserPresence(userId);
  if (!userId || !state.online) return null;

  const dotCls = {
    sm: "h-2.5 w-2.5 ring-2 bottom-0 right-0",
    md: "h-3 w-3 ring-2 bottom-0 right-0",
    lg: "h-3.5 w-3.5 ring-2 bottom-0.5 right-0.5",
    xl: "h-4.5 w-4.5 ring-[3px] bottom-0.5 right-0.5",
  }[size];

  return (
    <span
      role="status"
      aria-label="En ligne"
      title="En ligne"
      className={`pointer-events-none absolute z-10 ${dotCls} rounded-full bg-emerald-500 ring-white shadow-xs`}
    />
  );
}

export function PresenceBadge({
  userId,
  showLastSeen = false,
  inverted = false,
}: {
  userId?: string | null;
  showLastSeen?: boolean;
  inverted?: boolean;
}) {
  const state = useUserPresence(userId);
  if (!userId) return null;

  if (state.online) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
          inverted
            ? "bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40"
            : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
        }`}
      >
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
        En ligne
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        inverted
          ? "bg-white/15 text-client-100"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-slate-400" aria-hidden="true" />
      {showLastSeen && state.lastSeen ? `Vu ${formatLastSeen(state.lastSeen)}` : "Hors ligne"}
    </span>
  );
}
