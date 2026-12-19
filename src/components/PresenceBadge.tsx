"use client";

import { useEffect, useState } from "react";
import { subscribeUserPresence, type PresenceState } from "@/lib/firebase-service";

function formatLastSeen(ts: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 60) return `il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `il y a ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  return `il y a ${diffD} j`;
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
  const [state, setState] = useState<PresenceState>({ online: false, lastSeen: null });

  useEffect(() => {
    setState({ online: false, lastSeen: null });
    if (!userId) return;
    return subscribeUserPresence(userId, setState);
  }, [userId]);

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
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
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
      <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true" />
      {showLastSeen && state.lastSeen ? `Hors ligne · ${formatLastSeen(state.lastSeen)}` : "Hors ligne"}
    </span>
  );
}
