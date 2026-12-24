"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { safeImageSrc } from "@/lib/validation";
import AppShell, { useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { OfferLifecycleStepper, getLifecycleBadgeMeta } from "@/components/OfferLifecycleStepper";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Badge, Empty, SkeletonList } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api, peekApi } from "@/lib/api-client";
import { normalizeProxyjobIdSearch } from "@/lib/proxyjob-id";
import type { ChatMessage, Conversation, OfferItem } from "@/lib/types";
import { fileToDataUrl } from "@/lib/image";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Briefcase,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ImageIcon,
  Loader2,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from "lucide-react";

type Peer = { id: string; proxyjob_id?: string; name: string; avatar?: string | null; isArtisan?: boolean };

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Aujourd'hui";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function formatConvDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function MessagerieSkeleton() {
  return (
    <div role="status" aria-label="Chargement de la messagerie" className="space-y-4">
      <div className="flex items-center justify-between gap-2.5">
        <div className="pj-skeleton h-9 w-40 rounded-2xl" />
        <div className="pj-skeleton h-11 w-11 rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-4">
          <SkeletonList count={3} />
        </div>
        <div className="hidden md:col-span-8 md:block">
          <div className="pj-skeleton h-[calc(100dvh-13rem)] rounded-3xl lg:h-[calc(100dvh-13.5rem)]" />
        </div>
      </div>
    </div>
  );
}

export default function MessageriePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[var(--surface-canvas)] p-4">
          <MessagerieSkeleton />
        </div>
      }
    >
      <MessagerieRouteShell />
    </Suspense>
  );
}

function MessagerieRouteShell() {
  const searchParams = useSearchParams();
  const hasThread = Boolean(searchParams.get("with"));
  return (
    <AppShell
      space="client"
      allowAnySpace
      hideHeader
      hideMobileNav={hasThread}
      fullHeight={hasThread}
      title="Messagerie"
    >
      <Messenger />
    </AppShell>
  );
}

function Messenger() {
  const { me, loading: sessionLoading, refresh } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const withId = searchParams.get("with");
  const initConv = peekApi<{ conversations: Conversation[] }>("/api/messages");

  const [conversations, setConversations] = useState<Conversation[]>(() => initConv?.conversations ?? []);
  const [convSearch, setConvSearch] = useState("");
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [other, setOther] = useState<Peer | null>(null);
  const [missions, setMissions] = useState<OfferItem[]>([]);
  const [missionsError, setMissionsError] = useState("");
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [missionPanelOpen, setMissionPanelOpen] = useState(true);
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [msgError, setMsgError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(() => !(!withId && initConv));
  const [loadingThread, setLoadingThread] = useState(() => Boolean(withId));
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const convReqRef = useRef(0);
  const threadReqRef = useRef(0);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    if (!sessionLoading && (!me || me.emailVerificationRequired)) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
    }
  }, [sessionLoading, me, router]);

  const loadConversations = useCallback(async () => {
    const reqId = ++convReqRef.current;
    try {
      const res = await api<{ conversations: Conversation[] }>("/api/messages");
      if (convReqRef.current !== reqId) return;
      setConversations(res.conversations);
    } catch (e) {
      if (convReqRef.current !== reqId) return;
      setLoadError((e as Error).message || "Impossible de charger vos messages.");
    } finally {
      if (convReqRef.current === reqId) setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    const reqId = ++threadReqRef.current;
    try {
      const [msgRes, missionRes] = await Promise.all([
        api<{ thread: ChatMessage[]; other: Peer | null }>(
          `/api/messages?with=${encodeURIComponent(id)}`
        ),
        api<{ missions: OfferItem[] }>(`/api/missions?with=${encodeURIComponent(id)}`)
          .then((r) => ({ missions: r.missions, err: "" }))
          .catch((err: Error) => ({
            missions: [] as OfferItem[],
            err: err.message || "Impossible de charger le suivi des prestations.",
          })),
      ]);
      if (threadReqRef.current !== reqId) return;
      setThread(msgRes.thread);
      setOther(msgRes.other);
      setMissions(missionRes.missions);
      setMissionsError(missionRes.err);
    } catch (e) {
      if (threadReqRef.current !== reqId) return;
      setLoadError((e as Error).message || "Impossible de charger cette conversation.");
    } finally {
      if (threadReqRef.current === reqId) {
        setLoading(false);
        setLoadingThread(false);
      }
    }
  }, []);

  const myUid = me?.user?.id;
  const emailVerificationPending = Boolean(me?.emailVerificationRequired);
  const withIdRef = useRef<string | null>(withId);
  useEffect(() => {
    withIdRef.current = withId;
  }, [withId]);

  useEffect(() => {
    if (sessionLoading || !myUid || emailVerificationPending) return;
    setLoadError("");
    setMissionsError("");
    loadConversations();
    if (withId) {
      setThread([]);
      setOther(null);
      setMissions([]);
      setSelectedMissionId(null);
      setLoadingThread(true);
      nearBottomRef.current = true;
      loadThread(withId).then(() => void refresh());
    } else {
      setThread([]);
      setOther(null);
      setMissions([]);
      setSelectedMissionId(null);
      setLoadingThread(false);
    }
  }, [sessionLoading, myUid, emailVerificationPending, withId, loadThread, loadConversations, refresh]);

  // Abonnements temps réel Firestore (messages reçus/envoyés + évolution des missions)
  useEffect(() => {
    if (!myUid || emailVerificationPending) return;
    let initialRecv = true;
    let initialSent = true;
    let initialOfferClient = true;
    let initialOfferArtisan = true;

    const onUpdate = () => {
      void loadConversations();
      const activePeerId = withIdRef.current;
      if (activePeerId) {
        void loadThread(activePeerId);
        void refresh();
      }
    };

    const onSnapError = () => {
      setLoadError((prev) => prev || "Synchronisation temps réel interrompue. Utilisez « Réessayer ».");
    };

    const u1 = onSnapshot(
      query(
        collection(firestore, "messages"),
        where("receiverId", "==", myUid),
        orderBy("createdAt", "desc"),
        limit(20)
      ),
      () => {
        if (initialRecv) {
          initialRecv = false;
          return;
        }
        onUpdate();
      },
      onSnapError
    );
    const u2 = onSnapshot(
      query(
        collection(firestore, "messages"),
        where("senderId", "==", myUid),
        orderBy("createdAt", "desc"),
        limit(20)
      ),
      () => {
        if (initialSent) {
          initialSent = false;
          return;
        }
        onUpdate();
      },
      onSnapError
    );
    const u3 = onSnapshot(
      query(collection(firestore, "offers"), where("clientId", "==", myUid)),
      () => {
        if (initialOfferClient) {
          initialOfferClient = false;
          return;
        }
        const activePeerId = withIdRef.current;
        if (activePeerId) void loadThread(activePeerId);
      },
      onSnapError
    );
    const u4 = onSnapshot(
      query(collection(firestore, "offers"), where("acceptedArtisanId", "==", myUid)),
      () => {
        if (initialOfferArtisan) {
          initialOfferArtisan = false;
          return;
        }
        const activePeerId = withIdRef.current;
        if (activePeerId) void loadThread(activePeerId);
      },
      onSnapError
    );
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [myUid, emailVerificationPending, loadConversations, loadThread, refresh]);

  useEffect(() => {
    if (nearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [thread.length, withId]);

  const activeMission = useMemo(() => {
    if (missions.length === 0) return null;
    if (selectedMissionId) {
      const found = missions.find((m) => m.id === selectedMissionId);
      if (found) return found;
    }
    return (
      missions.find((m) =>
        ["pending_validation", "disputed", "in_progress"].includes(m.status)
      ) ?? missions[0]
    );
  }, [missions, selectedMissionId]);

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    const qId = normalizeProxyjobIdSearch(convSearch);
    return conversations.filter(
      (c) =>
        c.otherName.toLowerCase().includes(q) ||
        c.lastContent.toLowerCase().includes(q) ||
        (c.otherProxyjobId ?? "").toLowerCase().includes(q) ||
        Boolean(qId && c.otherProxyjobId === qId)
    );
  }, [conversations, convSearch]);

  const quickReplies = useMemo(() => {
    if (!activeMission || !myUid) {
      return [
        "Bonjour, êtes-vous disponible ?",
        "Pouvez-vous préciser vos disponibilités ?",
        "Merci, à très bientôt !",
      ];
    }
    const isClient = activeMission.clientId === myUid;
    if (activeMission.status === "in_progress") {
      return isClient
        ? ["Bonjour, avez-vous un créneau confirmé ?", "Tout se passe bien de votre côté ?"]
        : ["Je suis disponible aujourd'hui.", "Je suis en route.", "Prestation terminée, je vais la déclarer."];
    }
    if (activeMission.status === "pending_validation") {
      return isClient
        ? ["Je vérifie le travail et je confirme.", "Merci pour votre intervention !"]
        : ["N'hésitez pas à vérifier et confirmer si tout est bon."];
    }
    if (activeMission.status === "disputed") {
      return isClient
        ? ["Pouvez-vous revenir finaliser ce point ?", "Merci de me tenir informé."]
        : ["J'ai bien pris note, on règle ça rapidement.", "Problème corrigé, vous pouvez vérifier."];
    }
    return ["Merci pour cette prestation !", "Au plaisir de retravailler ensemble."];
  }, [activeMission, myUid]);

  if (sessionLoading && !me) return <MessagerieSkeleton />;
  if (!me || me.emailVerificationRequired) return null;

  const fallbackHome = me.spaces.includes("client") ? "/client" : "/artisan";

  async function send(overrideText?: string) {
    const bodyText = overrideText ?? text;
    if (sending || (!bodyText.trim() && !pendingImage) || !withId) return;
    setMsgError("");
    nearBottomRef.current = true;
    setSending(true);
    const prevText = text;
    const img = pendingImage;
    if (!overrideText) setText("");
    setPendingImage("");
    try {
      await api("/api/messages", {
        method: "POST",
        body: JSON.stringify({ to: withId, content: bodyText, imageUrl: img }),
      });
      await Promise.all([loadThread(withId), loadConversations()]);
    } catch (e) {
      if (!overrideText) setText(prevText);
      setPendingImage(img);
      setMsgError((e as Error).message || "Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  }

  async function attachImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsgError("");
    setUploading(true);
    try {
      const url = await fileToDataUrl(f, 700, 0.7);
      setPendingImage(url);
    } catch (ex) {
      setMsgError((ex as Error).message || "Image invalide ou trop lourde.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function handleThreadScroll() {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    nearBottomRef.current = distFromBottom <= 160;
    setShowScrollBottom(distFromBottom > 160);
  }

  function renderLifecycleCard(m: ChatMessage) {
    const st = m.lifecycleStatus;
    const cfg =
      st === "completed" || st === "reviewed"
        ? { cls: "border-emerald-200 bg-emerald-50/90 text-emerald-800", icon: st === "reviewed" ? Star : CheckCircle2 }
        : st === "disputed"
          ? { cls: "border-red-200 bg-red-50/90 text-red-700", icon: AlertTriangle }
          : st === "pending_validation"
            ? { cls: "border-artisan-300 bg-artisan-50 text-amber-900", icon: Clock }
            : { cls: "border-client-200 bg-client-50/90 text-client-800", icon: Sparkles };
    const Icon = cfg.icon;
    return (
      <div key={m.id} className="animate-pj-fade flex justify-center py-1">
        <div className={`inline-flex max-w-[92%] items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-semibold shadow-2xs ${cfg.cls}`}>
          <Icon size={14} aria-hidden="true" className="shrink-0" />
          <span>{m.content}</span>
          <span className="shrink-0 text-[10px] opacity-70">
            {new Date(m.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={withId ? "flex h-full min-h-0 flex-1 flex-col overflow-hidden" : "space-y-4"}>
      {!withId && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-3xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BackButton fallbackHref={fallbackHome} />
            <h1 className="font-display text-lg font-bold text-slate-900">
              Messages <span className="ml-1 font-sans text-sm font-medium text-slate-500">/ Messagerie</span>
            </h1>
          </div>
          <Link
            href="/securite"
            title="Conseils de sécurité ProxyJob"
            aria-label="Conseils de sécurité ProxyJob"
            className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:-translate-y-0.5 hover:bg-emerald-100"
          >
            <ShieldCheck size={17} aria-hidden="true" />
          </Link>
        </div>
      )}

      <div
        className={
          withId
            ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden md:grid md:grid-cols-12 md:gap-4"
            : "grid w-full grid-cols-1 gap-4 md:grid-cols-12"
        }
      >
        {loadError && !withId && (
          <div role="alert" className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                setLoadError("");
                setLoading(true);
                void loadConversations();
              }}
              className="pj-btn min-h-11 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50/40"
            >
              Réessayer
            </button>
          </div>
        )}

        {/* Colonne gauche : Liste conversations */}
        <section
          className={`${
            withId
              ? "hidden h-full min-h-0 flex-col gap-2.5 overflow-hidden md:col-span-4 md:flex"
              : "flex flex-col gap-2.5 md:col-span-4"
          }`}
        >
          {withId && (
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-3xl border border-slate-200/80 bg-white px-3.5 py-2 shadow-2xs">
              <div className="flex min-w-0 items-center gap-2">
                <BackButton fallbackHref={fallbackHome} label="Accueil" />
                <span className="truncate font-display text-sm font-bold text-slate-900">Messages</span>
              </div>
            </div>
          )}
          {conversations.length > 0 && (
            <div className="relative shrink-0">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                aria-label="Rechercher une conversation"
                placeholder="Rechercher un échange ou un ID (PJ-…)"
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                className="min-h-11 w-full rounded-2xl border border-slate-200/80 bg-white pl-9 pr-12 text-base text-slate-900 shadow-2xs outline-none transition-[border-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:ring-4 focus:ring-client-100/70 sm:text-sm"
              />
              {convSearch && (
                <button
                  type="button"
                  aria-label="Effacer la recherche"
                  onClick={() => setConvSearch("")}
                  className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-600 hover:text-slate-900"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )}

          {loading ? (
            <SkeletonList count={3} />
          ) : loadError && conversations.length === 0 ? (
            <Empty
              icon={MessageCircle}
              tone="client"
              title="Chargement interrompu"
              text="Appuyez sur Réessayer ci-dessus pour charger vos messages."
            />
          ) : conversations.length === 0 ? (
            <Empty
              icon={MessageCircle}
              tone="client"
              title="Aucune conversation"
              text="Contactez un jobeur ou un client depuis un profil ou une demande."
            />
          ) : filteredConversations.length === 0 ? (
            <p className="rounded-2xl bg-white p-4 text-center text-xs font-semibold text-slate-500">
              Aucun échange trouvé pour « {convSearch} ».
            </p>
          ) : (
            <div className={withId ? "min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5" : "space-y-2"}>
              {filteredConversations.map((c) => {
                const active = c.otherId === withId;
                return (
                  <Link
                    key={c.otherId}
                    href={`/messagerie?with=${encodeURIComponent(c.otherId)}`}
                    className={`pj-interactive flex items-center gap-3 rounded-3xl border p-3.5 ${
                      active
                        ? "border-client-400 bg-white shadow-sm ring-2 ring-client-200/75"
                        : "border-slate-200/80 bg-white shadow-2xs hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm"
                    }`}
                  >
                    <Avatar name={c.otherName} src={c.otherAvatar} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-slate-900">{c.otherName}</p>
                          <PresenceBadge userId={c.otherId} />
                          {c.otherProxyjobId && (
                            <span className="font-sans tabular-nums text-[10px] font-semibold text-slate-500">
                              {c.otherProxyjobId}
                            </span>
                          )}
                        </div>
                        <p className="shrink-0 text-[11px] font-medium text-slate-500">
                          {formatConvDate(c.lastAt)}
                        </p>
                      </div>
                      <p className={`mt-0.5 truncate text-xs sm:text-sm ${c.unread > 0 ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                        {c.lastContent}
                      </p>
                    </div>
                    {c.unread > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-client-600 px-1.5 text-[10px] font-semibold text-white">
                        {c.unread}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Colonne droite : Fil de discussion plein écran (en-tête et saisie fixes) */}
        <section
          className={`${
            withId ? "flex h-full min-h-0 flex-1 flex-col overflow-hidden md:col-span-8" : "hidden md:col-span-8 md:block"
          }`}
        >
          {withId ? (
            <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white md:rounded-3xl md:border md:border-slate-200/80 md:shadow-[var(--shadow-card)]">
              {/* Barre fixe interlocuteur (remplace la barre supérieure) */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    aria-label="Retour aux conversations"
                    onClick={() => {
                      router.push("/messagerie");
                      void loadConversations();
                    }}
                    className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 md:hidden"
                  >
                    <ArrowLeft size={19} aria-hidden="true" />
                  </button>
                  {other ? (
                    <Link
                      href={
                        other.isArtisan
                          ? `/client/artisan?id=${encodeURIComponent(other.id)}`
                          : `/utilisateur?id=${encodeURIComponent(other.id)}`
                      }
                      title={`Voir le profil de ${other.name}`}
                      className="pj-interactive group -mx-1 flex min-w-0 items-center gap-2.5 rounded-2xl px-1.5 py-1 hover:bg-slate-100/80"
                    >
                      <Avatar name={other.name} src={other.avatar} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <h1 className="truncate font-display text-sm font-bold text-slate-900 group-hover:text-client-600 sm:text-base">
                            {other.name}
                          </h1>
                          <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-client-600" />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <PresenceBadge userId={other.id} showLastSeen />
                          {other.proxyjob_id && (
                            <ProxyJobIdBadge proxyjobId={other.proxyjob_id} variant="inline" />
                          )}
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <h1 className="font-display text-base font-bold text-slate-900">Discussion</h1>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {activeMission && (
                    <button
                      type="button"
                      onClick={() => setMissionPanelOpen((v) => !v)}
                      aria-label="Afficher ou masquer le suivi de prestation"
                      className="pj-interactive inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Briefcase size={13} className="text-client-600" aria-hidden="true" />
                      <span className="hidden sm:inline">Suivi prestation</span>
                      <ChevronDown
                        size={14}
                        aria-hidden="true"
                        className={`transition-transform duration-200 ${missionPanelOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  )}
                  <Link
                    href="/securite"
                    title="Conseils de sécurité ProxyJob"
                    aria-label="Conseils de sécurité ProxyJob"
                    className="pj-interactive flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  >
                    <ShieldCheck size={17} aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {loadError && (
                <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLoadError("");
                      setLoadingThread(true);
                      void loadThread(withId);
                      void loadConversations();
                    }}
                    className="pj-btn min-h-11 rounded-xl bg-white px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200"
                  >
                    Réessayer
                  </button>
                </div>
              )}

              {/* Bandeau Suivi Cycle de vie de prestation intégré à la discussion */}
              {activeMission && missionPanelOpen && (
                <div className="animate-pj-slide max-h-[38dvh] shrink-0 overflow-y-auto border-b border-slate-100 bg-white/95 p-3 sm:p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-client-50 text-client-600">
                        <Briefcase size={14} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                          {activeMission.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {activeMission.clientId === me.user.id
                            ? `Prestataire : ${activeMission.acceptedArtisanName || other?.name || "Jobeur"}`
                            : `Client : ${activeMission.clientName}`}
                        </p>
                      </div>
                    </div>
                    {missions.length > 1 && (
                        <select
                        aria-label="Choisir la prestation liée"
                        value={activeMission.id}
                        onChange={(e) => setSelectedMissionId(e.target.value)}
                        className="min-h-11 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base font-semibold text-slate-700 outline-none focus:border-client-500 sm:text-xs"
                      >
                        {missions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} ({getLifecycleBadgeMeta(m.status, m.reviewed).label})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <OfferLifecycleStepper
                    mission={activeMission}
                    currentUid={me.user.id}
                    compact
                    onUpdated={() => {
                      void loadThread(withId);
                      void loadConversations();
                      void refresh();
                    }}
                  />
                </div>
              )}

              {missionsError && (
                <div role="status" className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs font-semibold text-amber-800">
                  {missionsError}
                </div>
              )}

              {/* Zone des messages (seule zone scrollable) */}
              <div
                ref={listRef}
                onScroll={handleThreadScroll}
                className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-[var(--surface-canvas)]/70 px-3.5 py-4 sm:px-5"
              >
                {loadingThread && thread.length === 0 ? (
                  <SkeletonList count={4} />
                ) : loadError && thread.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700">
                      <AlertTriangle size={22} aria-hidden="true" />
                    </span>
                    <p className="text-sm font-semibold text-slate-700">Discussion momentanément indisponible</p>
                    <p className="max-w-xs text-xs text-slate-500">Appuyez sur Réessayer ci-dessus pour recharger les messages.</p>
                  </div>
                ) : thread.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                      <MessageCircle size={22} aria-hidden="true" />
                    </span>
                    <p className="text-sm font-semibold text-slate-700">
                      Démarrez la discussion avec {other?.name ?? "cet utilisateur"}
                    </p>
                    <p className="max-w-xs text-xs text-slate-500">
                      Conservez vos échanges et photos ici pour sécuriser chaque étape de la prestation.
                    </p>
                  </div>
                ) : null}

                {thread.map((m, idx) => {
                  const prev = idx > 0 ? thread[idx - 1] : null;
                  const dayLabel = formatDayLabel(m.createdAt);
                  const prevDay = prev ? formatDayLabel(prev.createdAt) : null;
                  const showDay = dayLabel !== prevDay;
                  const mine = m.senderId === me.user.id;
                  const isGrouped =
                    !showDay &&
                    prev &&
                    prev.kind !== "lifecycle" &&
                    m.kind !== "lifecycle" &&
                    prev.senderId === m.senderId;

                  return (
                    <div key={m.id}>
                      {showDay && (
                        <div className="my-3 flex justify-center">
                          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-slate-500 shadow-2xs ring-1 ring-slate-200/70">
                            {dayLabel}
                          </span>
                        </div>
                      )}

                      {m.kind === "lifecycle" ? (
                        renderLifecycleCard(m)
                      ) : (
                        <div
                          className={`animate-pj-fade flex ${mine ? "justify-end" : "justify-start"} ${
                            isGrouped ? "mt-0.5" : "mt-2"
                          }`}
                        >
                          <div
                            className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-sm shadow-2xs sm:max-w-[75%] ${
                              mine
                                ? "rounded-br-sm bg-client-600 text-white"
                                : "rounded-bl-sm border border-slate-200/70 bg-white text-slate-800"
                            }`}
                          >
                            {safeImageSrc(m.imageUrl) && (
                              <button
                                type="button"
                                aria-label="Agrandir la photo"
                                onClick={() => setPreview({ src: safeImageSrc(m.imageUrl), alt: "Photo de la conversation" })}
                                className="mb-1.5 block aspect-video w-60 max-w-full overflow-hidden rounded-xl bg-black/10"
                              >
                                <img
                                  src={safeImageSrc(m.imageUrl)}
                                  alt="Photo envoyée"
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform active:scale-[0.98]"
                                />
                              </button>
                            )}
                            {m.content && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                            )}
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                mine ? "text-client-100" : "text-slate-500"
                              }`}
                            >
                              <span>
                                {new Date(m.createdAt).toLocaleTimeString("fr-FR", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {mine && (
                                m.read ? (
                                  <CheckCheck size={13} aria-label="Lu" className="text-artisan-300" />
                                ) : (
                                  <Check size={12} aria-label="Envoyé" />
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {showScrollBottom && (
                <button
                  type="button"
                  aria-label="Descendre aux derniers messages"
                  onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth" })}
                  className="pj-btn animate-pj-fade absolute bottom-24 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white text-client-600 shadow-md sm:bottom-28"
                >
                  <ArrowDown size={17} aria-hidden="true" />
                </button>
              )}

              {/* Réponses rapides contextuelles */}
              {!pendingImage && (
                <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3.5 py-2">
                  {quickReplies.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      onClick={() => send(qr)}
                      disabled={sending}
                      className="pj-interactive shrink-0 rounded-full border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:-translate-y-0.5 hover:border-client-300 hover:bg-client-50 hover:text-client-700"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
              )}

              {msgError && (
                <p role="alert" className="mx-3.5 mt-2 shrink-0 rounded-2xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
                  {msgError}
                </p>
              )}

              {pendingImage && (
                <div className="mx-3.5 mt-2 flex shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2">
                  <img src={pendingImage} alt="Photo à envoyer" width={48} height={48} className="h-12 w-12 rounded-xl object-cover" />
                  <p className="flex-1 text-xs font-semibold text-slate-600">Photo prête à être envoyée</p>
                  <button
                    type="button"
                    aria-label="Retirer la photo"
                    onClick={() => setPendingImage("")}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Barre de saisie fixe en bas */}
              <div className="flex shrink-0 items-end gap-2 border-t border-slate-100 bg-white px-3.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={attachImage} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || sending}
                  className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                  aria-label="Joindre une photo"
                >
                  {uploading ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <ImageIcon size={17} aria-hidden="true" />}
                </button>
                <textarea
                  rows={1}
                  maxLength={2000}
                  aria-label="Message à envoyer"
                  className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200/80 bg-slate-50/75 px-4 py-2.5 text-base text-slate-900 outline-none transition-[border-color,background-color,box-shadow] duration-200 ease-in-out focus:border-client-500 focus:bg-white focus:ring-4 focus:ring-client-100/70 sm:text-sm"
                  placeholder="Écrivez votre message… (Entrée pour envoyer)"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (msgError) setMsgError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <button
                  type="button"
                  aria-label="Envoyer le message"
                  onClick={() => send()}
                  disabled={sending || (!text.trim() && !pendingImage)}
                  className="pj-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white shadow-sm hover:bg-client-700 disabled:opacity-50"
                >
                  {sending ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ) : conversations.length > 0 ? (
            <div className="soft-card hidden h-[calc(100dvh-10rem)] items-center justify-center p-8 text-center md:flex lg:h-[calc(100dvh-8rem)]">
              <div className="max-w-xs space-y-2.5">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                  <MessageCircle size={26} aria-hidden="true" />
                </span>
                <p className="font-semibold text-slate-800">Sélectionnez une conversation</p>
                <p className="text-sm text-slate-500">
                  Choisissez un échange à gauche pour discuter en temps réel et suivre le cycle de validation des prestations.
                </p>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {preview && (
        <Lightbox images={[{ src: preview.src, alt: preview.alt }]} onClose={() => setPreview(null)} />
      )}
    </div>
  );
}
