"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { OfferLifecycleStepper, getLifecycleBadgeMeta } from "@/components/OfferLifecycleStepper";
import { PresenceBadge } from "@/components/PresenceBadge";
import { Avatar, Badge, Empty, SkeletonList, Spinner } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api, peekApi } from "@/lib/api-client";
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

type Peer = { id: string; name: string; avatar?: string | null };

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

export default function MessageriePage() {
  return (
    <SessionProvider>
      <Suspense fallback={<Spinner />}>
        <Messenger />
      </Suspense>
    </SessionProvider>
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
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [missionPanelOpen, setMissionPanelOpen] = useState(true);
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [msgError, setMsgError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(() => !(!withId && initConv));
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sessionLoading && !me) {
      router.replace("/auth");
    }
  }, [sessionLoading, me, router]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api<{ conversations: Conversation[] }>("/api/messages");
      setConversations(res.conversations);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger vos messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    try {
      const [msgRes, missionRes] = await Promise.all([
        api<{ thread: ChatMessage[]; other: Peer | null }>(
          `/api/messages?with=${encodeURIComponent(id)}`
        ),
        api<{ missions: OfferItem[] }>(`/api/missions?with=${encodeURIComponent(id)}`).catch(() => ({
          missions: [],
        })),
      ]);
      setThread(msgRes.thread);
      setOther(msgRes.other);
      setMissions(missionRes.missions);
    } catch (e) {
      setLoadError((e as Error).message || "Impossible de charger cette conversation.");
    } finally {
      setLoading(false);
    }
  }, []);

  const myUid = me?.user?.id;
  useEffect(() => {
    if (sessionLoading || !myUid) return;
    setLoadError("");
    loadConversations();
    if (withId) {
      loadThread(withId).then(() => void refresh());
    } else {
      setMissions([]);
      setSelectedMissionId(null);
    }
  }, [sessionLoading, myUid, withId, loadThread, loadConversations, refresh]);

  // Abonnements temps réel Firestore (messages reçus/envoyés + évolution des missions)
  useEffect(() => {
    if (!myUid) return;
    let initialRecv = true;
    let initialSent = true;
    let initialOfferClient = true;
    let initialOfferArtisan = true;

    const onUpdate = () => {
      void loadConversations();
      if (withId) {
        void loadThread(withId);
        void refresh();
      }
    };

    const u1 = onSnapshot(
      query(collection(firestore, "messages"), where("receiverId", "==", myUid)),
      () => {
        if (initialRecv) {
          initialRecv = false;
          return;
        }
        onUpdate();
      },
      () => {}
    );
    const u2 = onSnapshot(
      query(collection(firestore, "messages"), where("senderId", "==", myUid)),
      () => {
        if (initialSent) {
          initialSent = false;
          return;
        }
        onUpdate();
      },
      () => {}
    );
    const u3 = onSnapshot(
      query(collection(firestore, "offers"), where("clientId", "==", myUid)),
      () => {
        if (initialOfferClient) {
          initialOfferClient = false;
          return;
        }
        if (withId) void loadThread(withId);
      },
      () => {}
    );
    const u4 = onSnapshot(
      query(collection(firestore, "offers"), where("acceptedArtisanId", "==", myUid)),
      () => {
        if (initialOfferArtisan) {
          initialOfferArtisan = false;
          return;
        }
        if (withId) void loadThread(withId);
      },
      () => {}
    );
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [myUid, withId, loadConversations, loadThread, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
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
    return conversations.filter(
      (c) =>
        c.otherName.toLowerCase().includes(q) ||
        c.lastContent.toLowerCase().includes(q)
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

  if (sessionLoading && !me) return <Spinner />;
  if (!me) return null;

  const fallbackHome = me.spaces.includes("client") ? "/client" : "/artisan";

  async function send(overrideText?: string) {
    const bodyText = overrideText ?? text;
    if (sending || (!bodyText.trim() && !pendingImage) || !withId) return;
    setMsgError("");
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
    <div className="flex min-h-dvh flex-col bg-[#F4F7FB]">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {withId ? (
              <>
                <button
                  type="button"
                  aria-label="Retour aux conversations"
                  onClick={() => {
                    router.push("/messagerie");
                    loadConversations();
                  }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 md:hidden"
                >
                  <ArrowLeft size={19} aria-hidden="true" />
                </button>
                <span className="hidden md:inline-flex">
                  <BackButton fallbackHref={fallbackHome} label="Accueil" />
                </span>
                {other ? (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={other.name} src={other.avatar} size="sm" />
                    <div className="min-w-0">
                      <h1 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">{other.name}</h1>
                      <PresenceBadge userId={other.id} showLastSeen />
                    </div>
                  </div>
                ) : (
                  <h1 className="text-lg font-extrabold text-slate-900">Messagerie</h1>
                )}
              </>
            ) : (
              <>
                <BackButton fallbackHref={fallbackHome} />
                <h1 className="text-lg font-extrabold text-slate-900">
                  Messages <span className="ml-1 text-sm font-semibold text-slate-400">/ Messagerie</span>
                </h1>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {withId && activeMission && (
              <button
                type="button"
                onClick={() => setMissionPanelOpen((v) => !v)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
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
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            >
              <ShieldCheck size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="animate-pj-fade mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-4 px-3 pb-4 pt-3 sm:px-6 sm:pt-4 md:grid-cols-12"
      >
        {loadError && (
          <div role="alert" className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                setLoadError("");
                loadConversations();
                if (withId) loadThread(withId);
              }}
              className="min-h-10 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-red-700 ring-1 ring-red-200"
            >
              Réessayer
            </button>
          </div>
        )}

        {/* Colonne gauche : Liste conversations */}
        <section className={`${withId ? "hidden md:flex" : "flex"} flex-col gap-2.5 md:col-span-4 lg:col-span-4`}>
          {conversations.length > 0 && (
            <div className="relative">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                aria-label="Rechercher une conversation"
                placeholder="Rechercher un échange…"
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                className="min-h-11 w-full rounded-2xl border border-slate-200/80 bg-white pl-9 pr-9 text-base text-slate-900 shadow-2xs outline-none focus:border-client-500 sm:text-sm"
              />
              {convSearch && (
                <button
                  type="button"
                  aria-label="Effacer la recherche"
                  onClick={() => setConvSearch("")}
                  className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {loading ? (
            <SkeletonList count={3} />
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
            <div className="space-y-2">
              {filteredConversations.map((c) => {
                const active = c.otherId === withId;
                return (
                  <Link
                    key={c.otherId}
                    href={`/messagerie?with=${encodeURIComponent(c.otherId)}`}
                    className={`flex items-center gap-3 rounded-3xl border p-3.5 shadow-2xs transition-all active:scale-[0.98] ${
                      active
                        ? "border-client-400 bg-white ring-2 ring-client-100"
                        : "border-slate-200/80 bg-white hover:border-slate-300"
                    }`}
                  >
                    <Avatar name={c.otherName} src={c.otherAvatar} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <p className="truncate text-sm font-extrabold text-slate-900">{c.otherName}</p>
                          <PresenceBadge userId={c.otherId} />
                        </div>
                        <p className="shrink-0 text-[11px] font-medium text-slate-400">
                          {formatConvDate(c.lastAt)}
                        </p>
                      </div>
                      <p className={`mt-0.5 truncate text-xs sm:text-sm ${c.unread > 0 ? "font-bold text-slate-900" : "text-slate-500"}`}>
                        {c.lastContent}
                      </p>
                    </div>
                    {c.unread > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-client-600 px-1.5 text-[10px] font-bold text-white">
                        {c.unread}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Colonne droite : Fil de discussion dynamique + Cycle de vie prestation */}
        <section className={`${withId ? "block" : "hidden md:block"} md:col-span-8`}>
          {withId ? (
            <div className="soft-card relative flex h-[calc(100dvh-6.2rem)] flex-col overflow-hidden p-0 sm:h-[calc(100dvh-7.2rem)]">
              {/* Bandeau Suivi Cycle de vie de prestation intégré à la discussion */}
              {activeMission && missionPanelOpen && (
                <div className="animate-pj-slide border-b border-slate-100 bg-white/95 p-3 sm:p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-client-50 text-client-600">
                        <Briefcase size={14} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-slate-900 sm:text-sm">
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
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700"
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

              {/* Zone des messages */}
              <div
                ref={listRef}
                onScroll={handleThreadScroll}
                className="flex-1 space-y-2 overflow-y-auto bg-[#F8FAFC]/70 px-3.5 py-4 sm:px-5"
              >
                {thread.length === 0 && (
                  <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                      <MessageCircle size={22} aria-hidden="true" />
                    </span>
                    <p className="text-sm font-bold text-slate-700">
                      Démarrez la discussion avec {other?.name ?? "cet utilisateur"}
                    </p>
                    <p className="max-w-xs text-xs text-slate-400">
                      Conservez vos échanges et photos ici pour sécuriser chaque étape de la prestation.
                    </p>
                  </div>
                )}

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
                          <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-400 shadow-2xs ring-1 ring-slate-200/70">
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
                            {m.imageUrl && (
                              <button
                                type="button"
                                aria-label="Agrandir la photo"
                                onClick={() => setPreview({ src: m.imageUrl as string, alt: "Photo de la conversation" })}
                                className="mb-1.5 block aspect-video w-60 max-w-full overflow-hidden rounded-xl bg-black/10"
                              >
                                <img
                                  src={m.imageUrl}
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
                                mine ? "text-client-100" : "text-slate-400"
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
                  className="animate-pj-fade absolute bottom-28 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-client-600 shadow-md transition-transform active:scale-90"
                >
                  <ArrowDown size={17} aria-hidden="true" />
                </button>
              )}

              {/* Réponses rapides contextuelles */}
              {!pendingImage && (
                <div className="flex gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-3.5 py-2">
                  {quickReplies.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      onClick={() => send(qr)}
                      disabled={sending}
                      className="shrink-0 rounded-full border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-client-300 hover:bg-client-50 hover:text-client-700 active:scale-95"
                    >
                      {qr}
                    </button>
                  ))}
                </div>
              )}

              {msgError && (
                <p role="alert" className="mx-3.5 mt-2 rounded-2xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-600">
                  {msgError}
                </p>
              )}

              {pendingImage && (
                <div className="mx-3.5 mt-2 flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2">
                  <img src={pendingImage} alt="Photo à envoyer" width={48} height={48} className="h-12 w-12 rounded-xl object-cover" />
                  <p className="flex-1 text-xs font-semibold text-slate-600">Photo prête à être envoyée</p>
                  <button
                    type="button"
                    aria-label="Retirer la photo"
                    onClick={() => setPendingImage("")}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Barre de saisie dynamique */}
              <div className="flex items-end gap-2 border-t border-slate-100 bg-white px-3.5 py-2.5">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={attachImage} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || sending}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-600 transition-transform active:scale-90 hover:bg-slate-100 disabled:opacity-60"
                  aria-label="Joindre une photo"
                >
                  {uploading ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <ImageIcon size={17} aria-hidden="true" />}
                </button>
                <textarea
                  rows={1}
                  aria-label="Message à envoyer"
                  className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-base text-slate-900 outline-none transition focus:border-client-500 focus:bg-white sm:text-sm"
                  placeholder="Écrivez votre message… (Entrée pour envoyer)"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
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
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white shadow-sm transition-transform active:scale-90 disabled:opacity-50"
                >
                  {sending ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ) : conversations.length > 0 ? (
            <div className="soft-card hidden h-[calc(100dvh-7.2rem)] items-center justify-center p-8 text-center md:flex">
              <div className="max-w-xs space-y-2.5">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                  <MessageCircle size={26} aria-hidden="true" />
                </span>
                <p className="font-extrabold text-slate-800">Sélectionnez une conversation</p>
                <p className="text-sm text-slate-500">
                  Choisissez un échange à gauche pour discuter en temps réel et suivre le cycle de validation des prestations.
                </p>
              </div>
            </div>
          ) : null}
        </section>
      </main>

      {preview && (
        <Lightbox images={[{ src: preview.src, alt: preview.alt }]} onClose={() => setPreview(null)} />
      )}
    </div>
  );
}
