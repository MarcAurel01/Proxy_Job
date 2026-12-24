"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import {
  ALLOWED_DOCUMENT_ACCEPT,
  ALLOWED_DOCUMENT_MIME_TYPES,
  formatFileSize,
  MAX_DOCUMENT_RAW_BYTES,
  safeDocumentDataUrl,
  safeDownloadFilename,
  safeImageSrc,
  safeMapsUrl,
} from "@/lib/validation";
import AppShell, { useSession } from "@/components/AppShell";
import { OfferLifecycleStepper, getLifecycleBadgeMeta } from "@/components/OfferLifecycleStepper";
import { formatLastSeen, useUserPresence, useUsersPresenceMap } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Empty, SkeletonList } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api, peekApi } from "@/lib/api-client";
import { fileToDataUrl } from "@/lib/image";
import { requestLocation } from "@/lib/location";
import { normalizeProxyjobIdSearch } from "@/lib/proxyjob-id";
import type {
  ChatDocumentAttachment,
  ChatLocationAttachment,
  ChatMessage,
  Conversation,
  OfferItem,
} from "@/lib/types";
import {
  AlertTriangle,
  ArrowDown,
  Briefcase,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Home,
  ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  UserRound,
  X,
} from "lucide-react";

type Peer = {
  id: string;
  proxyjob_id?: string;
  name: string;
  avatar?: string | null;
  isArtisan?: boolean;
};

type AttachmentKey = "document" | "camera" | "gallery" | "location";

const ATTACHMENT_ACTIONS: ReadonlyArray<{
  key: AttachmentKey;
  label: string;
  hint: string;
  icon: typeof FileText;
  tileCls: string;
}> = [
  {
    key: "document",
    label: "Document",
    hint: "PDF, DOC…",
    icon: FileText,
    tileCls: "bg-client-50 text-client-700 ring-1 ring-client-200/80 group-hover:bg-client-100",
  },
  {
    key: "camera",
    label: "Caméra",
    hint: "Photo live",
    icon: Camera,
    tileCls: "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80 group-hover:bg-amber-100",
  },
  {
    key: "gallery",
    label: "Photos",
    hint: "Galerie",
    icon: ImageIcon,
    tileCls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 group-hover:bg-emerald-100",
  },
  {
    key: "location",
    label: "Position",
    hint: "GPS exact",
    icon: MapPin,
    tileCls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 group-hover:bg-rose-100",
  },
];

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

function formatMsgTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function formatConvDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return formatMsgTime(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Hier";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Impossible de lire le document."));
    };
    reader.onerror = () => reject(new Error("Erreur lors de la lecture du document."));
    reader.readAsDataURL(file);
  });
}

function renderPreviewSnippet(lastContent: string) {
  if (lastContent.startsWith("Position partagée")) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <MapPin size={12} aria-hidden="true" className="shrink-0 text-rose-500" />
        <span className="truncate">{lastContent}</span>
      </span>
    );
  }
  if (lastContent.startsWith("Document :")) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <FileText size={12} aria-hidden="true" className="shrink-0 text-client-600" />
        <span className="truncate">{lastContent}</span>
      </span>
    );
  }
  if (lastContent === "Photo jointe") {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <ImageIcon size={12} aria-hidden="true" className="shrink-0 text-emerald-600" />
        <span className="truncate">Photo</span>
      </span>
    );
  }
  return <span className="truncate">{lastContent}</span>;
}

function MessagerieSkeleton() {
  return (
    <div role="status" aria-label="Chargement de la messagerie" className="space-y-4">
      <div className="pj-skeleton h-16 w-full rounded-3xl" />
      <div className="pj-skeleton h-11 w-full rounded-full" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="md:col-span-4">
          <SkeletonList count={4} />
        </div>
        <div className="hidden md:col-span-8 md:block">
          <div className="pj-skeleton h-[calc(100dvh-8rem)] rounded-3xl" />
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

  const [conversations, setConversations] = useState<Conversation[]>(
    () => initConv?.conversations ?? []
  );
  const [convSearch, setConvSearch] = useState("");
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [other, setOther] = useState<Peer | null>(null);
  const [missions, setMissions] = useState<OfferItem[]>([]);
  const [missionsError, setMissionsError] = useState("");
  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [missionPanelOpen, setMissionPanelOpen] = useState(true);
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [pendingDoc, setPendingDoc] = useState<ChatDocumentAttachment | null>(null);
  const [pendingLocation, setPendingLocation] = useState<ChatLocationAttachment | null>(null);
  const [attachSheetOpen, setAttachSheetOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [locating, setLocating] = useState(false);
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
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const convReqRef = useRef(0);
  const threadReqRef = useRef(0);
  const nearBottomRef = useRef(true);

  const convPeerIds = useMemo(() => conversations.map((c) => c.otherId), [conversations]);
  const presenceMap = useUsersPresenceMap(convPeerIds);
  const peerPresence = useUserPresence(withId);

  const onlinePeers = useMemo(
    () => conversations.filter((c) => presenceMap[c.otherId]?.online),
    [conversations, presenceMap]
  );

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread || 0), 0),
    [conversations]
  );

  useEffect(() => {
    if (!sessionLoading && (!me || me.emailVerificationRequired)) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
    }
  }, [sessionLoading, me, router]);

  useEffect(() => {
    if (!attachSheetOpen && !moreMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAttachSheetOpen(false);
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachSheetOpen, moreMenuOpen]);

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
    setAttachSheetOpen(false);
    setMoreMenuOpen(false);
    setPendingImage("");
    setPendingDoc(null);
    setPendingLocation(null);
    setMsgError("");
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
  }, [
    sessionLoading,
    myUid,
    emailVerificationPending,
    withId,
    loadThread,
    loadConversations,
    refresh,
  ]);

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
      setLoadError(
        (prev) => prev || "Synchronisation temps réel interrompue. Utilisez « Réessayer »."
      );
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
        ? ["Bonjour, des nouvelles de l'intervention ?", "À quelle heure passez-vous ?"]
        : ["Je suis en route.", "Prestation en cours, je vous tiens informé."];
    }
    if (activeMission.status === "pending_validation") {
      return isClient
        ? ["Merci, je vérifie tout de suite.", "C'est parfait, je vais valider."]
        : ["Le travail est terminé, pouvez-vous valider ?"];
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
  const hasPendingAttachment = Boolean(pendingImage || pendingDoc || pendingLocation);
  const canSend =
    !sending && !uploading && !locating && (Boolean(text.trim()) || hasPendingAttachment);

  function clearAttachments() {
    setPendingImage("");
    setPendingDoc(null);
    setPendingLocation(null);
  }

  function handleAttachmentAction(key: AttachmentKey) {
    if (key === "document") {
      docRef.current?.click();
      return;
    }
    if (key === "camera") {
      cameraRef.current?.click();
      return;
    }
    if (key === "gallery") {
      galleryRef.current?.click();
      return;
    }
    void attachCurrentLocation();
  }

  async function send(overrideText?: string) {
    const bodyText = overrideText ?? text;
    if (sending || !withId) return;
    const sendingImg = overrideText ? "" : pendingImage;
    const sendingDoc = overrideText ? null : pendingDoc;
    const sendingLoc = overrideText ? null : pendingLocation;
    if (!bodyText.trim() && !sendingImg && !sendingDoc && !sendingLoc) return;

    setMsgError("");
    nearBottomRef.current = true;
    setSending(true);
    const prevText = text;
    if (!overrideText) {
      setText("");
      clearAttachments();
    }
    setAttachSheetOpen(false);
    try {
      await api("/api/messages", {
        method: "POST",
        body: JSON.stringify({
          to: withId,
          content: bodyText,
          imageUrl: sendingImg,
          ...(sendingDoc ? { document: sendingDoc } : {}),
          ...(sendingLoc ? { location: sendingLoc } : {}),
        }),
      });
      await Promise.all([loadThread(withId), loadConversations()]);
    } catch (e) {
      if (!overrideText) {
        setText(prevText);
        if (sendingImg) setPendingImage(sendingImg);
        if (sendingDoc) setPendingDoc(sendingDoc);
        if (sendingLoc) setPendingLocation(sendingLoc);
      }
      setMsgError((e as Error).message || "Impossible d'envoyer le message.");
    } finally {
      setSending(false);
    }
  }

  async function attachImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setAttachSheetOpen(false);
    if (!f) return;
    setMsgError("");
    setUploading(true);
    try {
      const url = await fileToDataUrl(f, 800, 0.72);
      setPendingDoc(null);
      setPendingLocation(null);
      setPendingImage(url);
    } catch (ex) {
      setMsgError((ex as Error).message || "Photo invalide ou trop lourde.");
    } finally {
      setUploading(false);
      if (galleryRef.current) galleryRef.current.value = "";
      if (cameraRef.current) cameraRef.current.value = "";
    }
  }

  async function attachDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setAttachSheetOpen(false);
    if (!f) return;
    setMsgError("");
    const mime = (f.type || "").trim().toLowerCase();
    if (!(ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(mime)) {
      setMsgError(
        "Format de document non supporté. Formats acceptés : PDF, TXT, CSV, DOC, DOCX, XLS, XLSX."
      );
      if (docRef.current) docRef.current.value = "";
      return;
    }
    if (f.size <= 0 || f.size > MAX_DOCUMENT_RAW_BYTES) {
      setMsgError("Le document est trop volumineux (taille maximale : 500 Ko).");
      if (docRef.current) docRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(f);
      const safe = safeDocumentDataUrl(dataUrl, mime);
      if (!safe) {
        throw new Error("Document invalide ou corrompu.");
      }
      setPendingImage("");
      setPendingLocation(null);
      setPendingDoc({
        name: f.name.slice(0, 160),
        mimeType: mime,
        size: f.size,
        dataUrl: safe,
      });
    } catch (ex) {
      setMsgError((ex as Error).message || "Impossible de joindre ce document.");
    } finally {
      setUploading(false);
      if (docRef.current) docRef.current.value = "";
    }
  }

  async function attachCurrentLocation() {
    if (locating) return;
    setAttachSheetOpen(false);
    setMsgError("");
    setLocating(true);
    try {
      const p = await requestLocation(me?.user.id);
      setPendingImage("");
      setPendingDoc(null);
      setPendingLocation({
        lat: p.lat,
        lng: p.lng,
        ...(p.city ? { label: p.city.slice(0, 200) } : {}),
      });
    } catch (ex) {
      setMsgError(
        (ex as Error).message ||
          "Impossible de récupérer votre position actuelle. Vérifiez le GPS du téléphone."
      );
    } finally {
      setLocating(false);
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
        ? {
            cls: "border-emerald-200/90 bg-emerald-50/95 text-emerald-800 shadow-[0_2px_10px_-6px_rgba(16,185,129,0.45)]",
            icon: st === "reviewed" ? Star : CheckCircle2,
          }
        : st === "disputed"
          ? {
              cls: "border-red-200/90 bg-red-50/95 text-red-700 shadow-[0_2px_10px_-6px_rgba(239,68,68,0.35)]",
              icon: AlertTriangle,
            }
          : st === "pending_validation"
            ? {
                cls: "border-artisan-300 bg-artisan-50/95 text-amber-900 shadow-[0_2px_10px_-6px_rgba(245,158,11,0.35)]",
                icon: Clock,
              }
            : {
                cls: "border-client-200/90 bg-white/95 text-client-800 shadow-[0_2px_10px_-6px_rgba(30,64,175,0.28)]",
                icon: Sparkles,
              };
    const Icon = cfg.icon;
    return (
      <div key={m.id} className="animate-pj-fade flex justify-center py-2">
        <div
          className={`inline-flex max-w-[94%] items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold backdrop-blur-xs ${cfg.cls}`}
        >
          <Icon size={14} aria-hidden="true" className="shrink-0" />
          <span>{m.content}</span>
          <span className="shrink-0 text-[10px] font-medium opacity-70 tabular-nums">
            {formatMsgTime(m.createdAt)}
          </span>
        </div>
      </div>
    );
  }

  const peerProfileHref = other
    ? other.isArtisan
      ? `/client/artisan?id=${encodeURIComponent(other.id)}`
      : `/utilisateur?id=${encodeURIComponent(other.id)}`
    : "#";

  const peerStatusText = peerPresence.online
    ? "En ligne"
    : peerPresence.lastSeen
      ? `Vu ${formatLastSeen(peerPresence.lastSeen)}`
      : "";

  return (
    <div className={withId ? "flex h-full min-h-0 flex-1 flex-col overflow-hidden" : "space-y-4"}>
      {/* ── En-tête ProxyJob Clean & Soft de la liste des messages ── */}
      {!withId && (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-4 text-white shadow-[var(--shadow-float-client)] sm:p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-white/10 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 left-1/3 h-28 w-28 rounded-full bg-artisan-400/20 blur-2xl"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-xs">
                <MessageCircle size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl font-bold tracking-tight sm:text-2xl">
                    Messages
                  </h1>
                  {totalUnread > 0 && (
                    <span className="rounded-full bg-artisan-500 px-2.5 py-0.5 text-[11px] font-semibold text-slate-950 shadow-2xs tabular-nums">
                      {totalUnread} non lu{totalUnread > 1 ? "s" : ""}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-client-100/95">
                  Échanges directs, partage de position et suivi des prestations
                </p>
              </div>
            </div>
            <Link
              href="/securite"
              title="Conseils de sécurité ProxyJob"
              aria-label="Conseils de sécurité ProxyJob"
              className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 text-white backdrop-blur-xs hover:bg-white/25"
            >
              <ShieldCheck size={19} aria-hidden="true" />
            </Link>
          </div>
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
          <div
            role="alert"
            className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
          >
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

        {/* ── Colonne gauche : Recherche + Contacts en ligne + Liste ── */}
        <section
          className={`${
            withId
              ? "hidden h-full min-h-0 flex-col gap-3 overflow-hidden md:col-span-4 md:flex"
              : "flex flex-col gap-3.5 md:col-span-5 lg:col-span-4"
          }`}
        >
          {withId && (
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-3xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-[var(--shadow-card)]">
              <Link
                href="/messagerie"
                className="flex min-w-0 items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900 hover:text-client-600"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-client-50 text-client-600">
                  <MessageCircle size={16} aria-hidden="true" />
                </span>
                <span className="truncate">Messages</span>
                {totalUnread > 0 && (
                  <span className="rounded-full bg-client-600 px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                    {totalUnread}
                  </span>
                )}
              </Link>
              <Link
                href={fallbackHome}
                aria-label="Accueil"
                title="Retour à l'accueil"
                className="pj-interactive flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
              >
                <Home size={16} aria-hidden="true" />
              </Link>
            </div>
          )}

          {conversations.length > 0 && (
            <div className="relative shrink-0">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                aria-label="Rechercher une conversation"
                placeholder="Rechercher un échange ou un ID (PJ-…)"
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                className="min-h-11 w-full rounded-full border border-slate-200/85 bg-white pl-10 pr-11 text-base text-slate-900 shadow-xs placeholder:text-slate-400 outline-none transition-[border-color,box-shadow] duration-200 focus:border-client-500 focus:ring-4 focus:ring-client-100/80 sm:text-sm"
              />
              {convSearch && (
                <button
                  type="button"
                  aria-label="Effacer la recherche"
                  onClick={() => setConvSearch("")}
                  className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 hover:text-slate-900"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )}

          {/* Bandeau contacts en ligne (fidèle au template + finition ProxyJob) */}
          {!loading && onlinePeers.length > 0 && (
            <div className="shrink-0 rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-[var(--shadow-card)]">
              <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
                <p className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-900">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-100" aria-hidden="true" />
                  En ligne
                </p>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 tabular-nums">
                  {onlinePeers.length}
                </span>
              </div>
              <div className="no-scrollbar flex gap-3 overflow-x-auto px-0.5 py-1">
                {onlinePeers.map((c) => {
                  const firstName = c.otherName.split(" ")[0] || c.otherName;
                  return (
                    <Link
                      key={c.otherId}
                      href={`/messagerie?with=${encodeURIComponent(c.otherId)}`}
                      className="group flex w-14 shrink-0 flex-col items-center gap-1.5 text-center"
                    >
                      <Avatar
                        name={c.otherName}
                        src={c.otherAvatar}
                        size="md"
                        presenceUserId={c.otherId}
                        className="ring-2 ring-emerald-100 transition-transform duration-200 group-hover:scale-105"
                      />
                      <span className="w-full truncate text-[11px] font-medium text-slate-700 group-hover:text-client-600">
                        {firstName}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Carte Liste des conversations */}
          {loading ? (
            <SkeletonList count={4} />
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
            <p className="rounded-3xl border border-slate-200/80 bg-white p-5 text-center text-xs font-semibold text-slate-500 shadow-xs">
              Aucun échange trouvé pour « {convSearch} ».
            </p>
          ) : (
            <div
              className={
                withId
                  ? "min-h-0 flex-1 overflow-y-auto rounded-3xl border border-slate-200/80 bg-white shadow-[var(--shadow-card)]"
                  : "overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[var(--shadow-card)]"
              }
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                <p className="font-display text-xs font-bold text-slate-700">Discussions</p>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                  {filteredConversations.length}
                </span>
              </div>
              <div className="divide-y divide-slate-100/90">
                {filteredConversations.map((c) => {
                  const active = c.otherId === withId;
                  return (
                    <Link
                      key={c.otherId}
                      href={`/messagerie?with=${encodeURIComponent(c.otherId)}`}
                      className={`relative flex items-center gap-3 px-4 py-3.5 transition-colors duration-150 ${
                        active
                          ? "bg-client-50/75"
                          : "hover:bg-slate-50/90 active:bg-slate-100/70"
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-client-600"
                        />
                      )}
                      <Avatar
                        name={c.otherName}
                        src={c.otherAvatar}
                        size="md"
                        presenceUserId={c.otherId}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <p className="truncate font-display text-sm font-bold text-slate-900">
                              {c.otherName}
                            </p>
                          </div>
                          <p
                            className={`shrink-0 text-[11px] tabular-nums ${
                              c.unread > 0
                                ? "font-semibold text-client-600"
                                : "font-medium text-slate-500"
                            }`}
                          >
                            {formatConvDate(c.lastAt)}
                          </p>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p
                            className={`min-w-0 flex-1 truncate text-xs ${
                              c.unread > 0 ? "font-semibold text-slate-800" : "text-slate-500"
                            }`}
                          >
                            {renderPreviewSnippet(c.lastContent)}
                          </p>
                          {c.unread > 0 ? (
                            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-client-600 px-1.5 text-[10px] font-semibold text-white shadow-xs tabular-nums">
                              {c.unread > 99 ? "99+" : c.unread}
                            </span>
                          ) : (
                            c.otherProxyjobId && (
                              <span className="hidden shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 tabular-nums sm:inline">
                                {c.otherProxyjobId}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ── Colonne droite : Discussion plein écran ProxyJob x Template ── */}
        <section
          className={`${
            withId
              ? "flex h-full min-h-0 flex-1 flex-col overflow-hidden md:col-span-8"
              : "hidden md:col-span-7 md:block lg:col-span-8"
          }`}
        >
          {withId ? (
            <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white md:rounded-3xl md:border md:border-slate-200/80 md:shadow-[var(--shadow-card)]">
              {/* ── Barre interlocuteur FIXE en haut ── */}
              <header className="relative z-20 flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-2.5 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] shadow-[0_2px_14px_-8px_rgba(15,23,42,0.12)] backdrop-blur-md sm:px-4">
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
                  <button
                    type="button"
                    aria-label="Retour aux conversations"
                    onClick={() => {
                      router.push("/messagerie");
                      void loadConversations();
                    }}
                    className="pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100/90 text-slate-700 ring-1 ring-slate-200/70 hover:bg-slate-200/75 md:hidden"
                  >
                    <ChevronLeft size={21} aria-hidden="true" />
                  </button>
                  {other ? (
                    <Link
                      href={peerProfileHref}
                      title={`Voir le profil de ${other.name}`}
                      className="group flex min-w-0 items-center gap-2.5 rounded-2xl px-1.5 py-1 transition-colors hover:bg-slate-100/75"
                    >
                      <Avatar
                        name={other.name}
                        src={other.avatar}
                        size="md"
                        presenceUserId={other.id}
                      />
                      <div className="min-w-0">
                        <h1 className="truncate font-display text-sm font-bold text-slate-900 group-hover:text-client-600 sm:text-base">
                          {other.name}
                        </h1>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium">
                          {peerStatusText && (
                            <span
                              className={
                                peerPresence.online ? "font-semibold text-emerald-600" : "text-slate-500"
                              }
                            >
                              {peerStatusText}
                            </span>
                          )}
                          {other.proxyjob_id && (
                            <span className="truncate rounded-md bg-slate-100 px-1.5 py-px text-[10px] font-semibold text-slate-600 tabular-nums">
                              {other.proxyjob_id}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <h1 className="truncate font-display text-sm font-bold text-slate-900">
                      Discussion
                    </h1>
                  )}
                </div>

                {/* Actions circulaires fixes */}
                <div className="flex shrink-0 items-center gap-1.5">
                  {activeMission && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setMissionPanelOpen((v) => !v);
                      }}
                      aria-expanded={missionPanelOpen}
                      aria-label="Afficher ou masquer le suivi de prestation"
                      title="Suivi de prestation"
                      className={`pj-interactive relative flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                        missionPanelOpen
                          ? "border-client-200 bg-client-50 text-client-700 ring-2 ring-client-100/80"
                          : "border-slate-200/85 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <Briefcase size={18} aria-hidden="true" />
                      {activeMission.status === "pending_validation" && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-artisan-500 ring-2 ring-white"
                        />
                      )}
                    </button>
                  )}

                  <div className="relative">
                    <button
                      type="button"
                      aria-label="Plus d'options"
                      aria-expanded={moreMenuOpen}
                      onClick={() => setMoreMenuOpen((v) => !v)}
                      className="pj-interactive flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/85 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    >
                      <MoreHorizontal size={19} aria-hidden="true" />
                    </button>

                    {moreMenuOpen && (
                      <>
                        <div
                          aria-hidden="true"
                          onClick={() => setMoreMenuOpen(false)}
                          className="fixed inset-0 z-30"
                        />
                        <div
                          role="menu"
                          className="animate-pj-pop absolute right-0 top-12 z-40 w-64 overflow-hidden rounded-2xl border border-slate-200/85 bg-white p-1.5 shadow-xl"
                        >
                          {other && (
                            <Link
                              role="menuitem"
                              href={peerProfileHref}
                              onClick={() => setMoreMenuOpen(false)}
                              className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <UserRound size={15} className="text-client-600" aria-hidden="true" />
                              Voir le profil
                            </Link>
                          )}
                          {other?.proxyjob_id && (
                            <div className="px-2 py-1.5">
                              <ProxyJobIdBadge
                                proxyjobId={other.proxyjob_id}
                                variant="compact"
                                className="w-full justify-between"
                              />
                            </div>
                          )}
                          {activeMission && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMissionPanelOpen((v) => !v);
                                setMoreMenuOpen(false);
                              }}
                              className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Briefcase size={15} className="text-client-600" aria-hidden="true" />
                              {missionPanelOpen ? "Masquer le suivi" : "Afficher le suivi"}
                            </button>
                          )}
                          <Link
                            role="menuitem"
                            href="/securite"
                            onClick={() => setMoreMenuOpen(false)}
                            className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50/70"
                          >
                            <ShieldCheck size={15} aria-hidden="true" />
                            Conseils de sécurité
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </header>

              {loadError && (
                <div
                  role="alert"
                  className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700"
                >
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
                <div className="animate-pj-slide max-h-[36dvh] shrink-0 overflow-y-auto border-b border-slate-200/80 bg-gradient-to-b from-client-50/45 to-white p-3 sm:p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white shadow-2xs">
                        <Briefcase size={14} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-xs font-bold text-slate-900 sm:text-sm">
                          {activeMission.title}
                        </p>
                        <p className="text-[11px] font-medium text-slate-600">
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
                        className="min-h-11 max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-semibold text-slate-700 shadow-2xs outline-none focus:border-client-500 sm:text-xs"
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
                <div
                  role="status"
                  className="shrink-0 border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs font-semibold text-amber-800"
                >
                  {missionsError}
                </div>
              )}

              {/* ── Zone des messages (texturée, seule zone scrollable) ── */}
              <div
                ref={listRef}
                onScroll={handleThreadScroll}
                className="min-h-0 flex-1 space-y-1 overflow-y-auto bg-[#F0F3F8] bg-[radial-gradient(rgba(30,64,175,0.055)_1px,transparent_1px)] [background-size:18px_18px] px-3.5 py-4 sm:px-5"
              >
                {loadingThread && thread.length === 0 ? (
                  <SkeletonList count={4} />
                ) : loadError && thread.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700 shadow-xs">
                      <AlertTriangle size={22} aria-hidden="true" />
                    </span>
                    <p className="font-display text-sm font-bold text-slate-800">
                      Discussion momentanément indisponible
                    </p>
                    <p className="max-w-xs text-xs text-slate-500">
                      Appuyez sur Réessayer ci-dessus pour recharger les messages.
                    </p>
                  </div>
                ) : thread.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2.5 py-10 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-3xl bg-white text-client-600 shadow-sm ring-1 ring-slate-200/70">
                      <MessageCircle size={25} aria-hidden="true" />
                    </span>
                    <p className="font-display text-sm font-bold text-slate-800">
                      Démarrez la discussion avec {other?.name ?? "cet utilisateur"}
                    </p>
                    <p className="max-w-xs text-xs leading-relaxed text-slate-500">
                      Échangez vos messages, photos, documents PDF/Word ou votre localisation GPS en
                      toute sécurité.
                    </p>
                  </div>
                ) : null}

                {thread.map((m, idx) => {
                  const prev = idx > 0 ? thread[idx - 1] : null;
                  const next = idx < thread.length - 1 ? thread[idx + 1] : null;
                  const dayLabel = formatDayLabel(m.createdAt);
                  const prevDay = prev ? formatDayLabel(prev.createdAt) : null;
                  const nextDay = next ? formatDayLabel(next.createdAt) : null;
                  const showDay = dayLabel !== prevDay;
                  const mine = m.senderId === me.user.id;
                  const isGroupedTop =
                    !showDay &&
                    prev &&
                    prev.kind !== "lifecycle" &&
                    m.kind !== "lifecycle" &&
                    prev.senderId === m.senderId;
                  const isGroupEnd =
                    !next ||
                    nextDay !== dayLabel ||
                    next.kind === "lifecycle" ||
                    next.senderId !== m.senderId;

                  const safeImg = safeImageSrc(m.imageUrl);
                  const mapsUrl =
                    m.location && Number.isFinite(m.location.lat) && Number.isFinite(m.location.lng)
                      ? safeMapsUrl(m.location.lat, m.location.lng)
                      : "";
                  const safeDocUrl = m.document
                    ? safeDocumentDataUrl(m.document.dataUrl, m.document.mimeType)
                    : "";

                  return (
                    <div key={m.id}>
                      {showDay && (
                        <div className="my-4 flex justify-center">
                          <span className="rounded-full bg-white/95 px-3.5 py-1 text-[11px] font-semibold text-slate-600 shadow-xs ring-1 ring-slate-200/80 backdrop-blur-xs">
                            {dayLabel}
                          </span>
                        </div>
                      )}

                      {m.kind === "lifecycle" ? (
                        renderLifecycleCard(m)
                      ) : (
                        <div
                          className={`animate-pj-fade flex flex-col ${
                            mine ? "items-end" : "items-start"
                          } ${isGroupedTop ? "mt-1" : "mt-3"}`}
                        >
                          <div
                            className={`max-w-[84%] overflow-hidden text-sm sm:max-w-[72%] ${
                              safeImg && !m.content && !mapsUrl && !m.document
                                ? "rounded-2xl bg-transparent ring-2 ring-white shadow-sm"
                                : mine
                                  ? `bg-gradient-to-br from-client-600 to-client-700 text-white shadow-[0_3px_10px_-3px_rgba(30,64,175,0.42)] ${
                                      isGroupEnd ? "rounded-2xl rounded-br-md" : "rounded-2xl"
                                    }`
                                  : `bg-white text-slate-900 ring-1 ring-slate-200/80 shadow-[0_2px_8px_-4px_rgba(15,23,42,0.12)] ${
                                      isGroupEnd ? "rounded-2xl rounded-bl-md" : "rounded-2xl"
                                    }`
                            }`}
                          >
                            {safeImg && (
                              <button
                                type="button"
                                aria-label="Agrandir la photo"
                                onClick={() =>
                                  setPreview({ src: safeImg, alt: "Photo de la conversation" })
                                }
                                className="block w-64 max-w-full overflow-hidden bg-black/5"
                              >
                                <img
                                  src={safeImg}
                                  alt="Photo envoyée"
                                  loading="lazy"
                                  className="aspect-[4/3] w-full object-cover transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
                                />
                              </button>
                            )}

                            {m.location && mapsUrl && (
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`block min-w-56 overflow-hidden transition-opacity hover:opacity-95 ${
                                  mine ? "text-white" : "text-slate-900"
                                }`}
                              >
                                <div
                                  className={`flex items-center gap-3 px-3.5 py-3 ${
                                    mine
                                      ? "bg-white/10"
                                      : "bg-gradient-to-br from-client-50/90 to-sky-50/70"
                                  }`}
                                >
                                  <span
                                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-2xs ${
                                      mine
                                        ? "bg-white text-client-700"
                                        : "bg-rose-500 text-white"
                                    }`}
                                  >
                                    <MapPin size={20} aria-hidden="true" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-display text-xs font-bold">
                                      {m.location.label || "Position partagée"}
                                    </span>
                                    <span
                                      className={`mt-0.5 block truncate text-[11px] tabular-nums ${
                                        mine ? "text-client-100" : "text-slate-600"
                                      }`}
                                    >
                                      {m.location.lat.toFixed(4)}, {m.location.lng.toFixed(4)}
                                    </span>
                                  </span>
                                </div>
                                <div
                                  className={`flex items-center justify-between px-3.5 py-2 text-[11px] font-semibold ${
                                    mine
                                      ? "border-t border-white/15 text-white"
                                      : "border-t border-slate-100 text-client-700"
                                  }`}
                                >
                                  <span>Ouvrir dans Maps</span>
                                  <ExternalLink size={13} aria-hidden="true" />
                                </div>
                              </a>
                            )}

                            {m.document && safeDocUrl && (
                              <a
                                href={safeDocUrl}
                                download={safeDownloadFilename(m.document.name)}
                                className={`flex min-w-56 items-center gap-3 px-3.5 py-3 transition-opacity hover:opacity-95 ${
                                  mine ? "text-white" : "text-slate-900"
                                }`}
                              >
                                <span
                                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                                    mine
                                      ? "bg-white/20 text-white ring-1 ring-white/25"
                                      : "bg-client-50 text-client-700 ring-1 ring-client-200/70"
                                  }`}
                                >
                                  <FileText size={20} aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-display text-xs font-bold">
                                    {m.document.name}
                                  </span>
                                  <span
                                    className={`mt-0.5 block text-[11px] tabular-nums ${
                                      mine ? "text-client-100" : "text-slate-500"
                                    }`}
                                  >
                                    {formatFileSize(m.document.size)} · Télécharger
                                  </span>
                                </span>
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                    mine ? "bg-white/15" : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  <Download size={14} aria-hidden="true" />
                                </span>
                              </a>
                            )}

                            {m.content && (
                              <p className="whitespace-pre-wrap break-words px-3.5 py-2.5 leading-relaxed">
                                {m.content}
                              </p>
                            )}
                          </div>

                          {/* Horodatage et coches bleues HORS bulle (identique au template) */}
                          {isGroupEnd && (
                            <div
                              className={`mt-1 flex items-center gap-1 px-1 text-[11px] font-medium text-slate-500 tabular-nums ${
                                mine ? "justify-end" : "justify-start"
                              }`}
                            >
                              <span>{formatMsgTime(m.createdAt)}</span>
                              {mine &&
                                (m.read ? (
                                  <CheckCheck
                                    size={14}
                                    aria-label="Lu"
                                    className="text-client-600"
                                  />
                                ) : (
                                  <Check size={13} aria-label="Envoyé" className="text-slate-400" />
                                ))}
                            </div>
                          )}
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
                  className="pj-btn animate-pj-fade absolute bottom-28 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/90 bg-white text-client-600 shadow-lg"
                >
                  <ArrowDown size={17} aria-hidden="true" />
                </button>
              )}

              {/* Panneau Pièces jointes (bottom sheet stylé ProxyJob x Template) */}
              {attachSheetOpen && (
                <div className="absolute inset-0 z-30 flex flex-col justify-end">
                  <div
                    aria-hidden="true"
                    onClick={() => setAttachSheetOpen(false)}
                    className="flex-1 bg-slate-950/35 backdrop-blur-[2px]"
                  />
                  <div
                    role="dialog"
                    aria-label="Joindre un élément"
                    className="animate-pj-slide rounded-t-3xl border-t border-slate-200/70 bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl"
                  >
                    <div
                      aria-hidden="true"
                      className="mx-auto mb-3 h-1 w-11 rounded-full bg-slate-200"
                    />
                    <p className="mb-3 text-center font-display text-xs font-bold text-slate-700">
                      Joindre à la discussion
                    </p>
                    <div className="grid grid-cols-4 gap-2.5 sm:gap-4">
                      {ATTACHMENT_ACTIONS.map((act) => {
                        const Icon = act.icon;
                        return (
                          <button
                            key={act.key}
                            type="button"
                            onClick={() => handleAttachmentAction(act.key)}
                            disabled={uploading || locating || sending}
                            className="group flex flex-col items-center gap-1.5 rounded-2xl py-2 transition-transform active:scale-95 disabled:opacity-50"
                          >
                            <span
                              className={`flex h-14 w-14 items-center justify-center rounded-2xl shadow-2xs transition-all duration-200 ${act.tileCls}`}
                            >
                              <Icon size={23} aria-hidden="true" />
                            </span>
                            <span className="text-xs font-semibold text-slate-800">
                              {act.label}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500">
                              {act.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Zone inférieure fixe : Réponses rapides + aperçu + saisie */}
              <div className="shrink-0 border-t border-slate-200/80 bg-white/95 shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.1)] backdrop-blur-md">
                {!hasPendingAttachment && !attachSheetOpen && (
                  <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3.5 pt-2.5 pb-1 sm:px-4">
                    {quickReplies.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => void send(qr)}
                        disabled={sending}
                        className="pj-interactive shrink-0 rounded-full border border-slate-200/90 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:border-client-300 hover:bg-client-50 hover:text-client-700"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                )}

                {msgError && (
                  <p
                    role="alert"
                    className="mx-3.5 mt-2 rounded-2xl border border-red-200/80 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700"
                  >
                    {msgError}
                  </p>
                )}

                {locating && (
                  <div
                    role="status"
                    className="mx-3.5 mt-2 flex items-center gap-2 rounded-2xl border border-client-200/70 bg-client-50 px-3.5 py-2 text-xs font-semibold text-client-700"
                  >
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    Récupération de votre position…
                  </div>
                )}

                {pendingImage && (
                  <div className="mx-3.5 mt-2 flex items-center gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-2">
                    <img
                      src={pendingImage}
                      alt="Photo prête à envoyer"
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-xl object-cover ring-1 ring-white"
                    />
                    <p className="flex-1 text-xs font-semibold text-slate-800">
                      Photo prête à être envoyée
                    </p>
                    <button
                      type="button"
                      aria-label="Retirer la photo"
                      onClick={() => setPendingImage("")}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-white"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {pendingDoc && (
                  <div className="mx-3.5 mt-2 flex items-center gap-2.5 rounded-2xl border border-client-200/80 bg-client-50/60 p-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white shadow-2xs">
                      <FileText size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {pendingDoc.name}
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {formatFileSize(pendingDoc.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Retirer le document"
                      onClick={() => setPendingDoc(null)}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-white"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {pendingLocation && (
                  <div className="mx-3.5 mt-2 flex items-center gap-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/60 p-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-2xs">
                      <MapPin size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {pendingLocation.label || "Position actuelle"}
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {pendingLocation.lat.toFixed(4)}, {pendingLocation.lng.toFixed(4)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Retirer la localisation"
                      onClick={() => setPendingLocation(null)}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 hover:bg-white"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* Barre de saisie (+ | pilule | envoyer) */}
                <div className="flex items-end gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
                  <input
                    ref={galleryRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={attachImage}
                  />
                  <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={attachImage}
                  />
                  <input
                    ref={docRef}
                    type="file"
                    accept={ALLOWED_DOCUMENT_ACCEPT}
                    className="hidden"
                    onChange={attachDocument}
                  />

                  <button
                    type="button"
                    onClick={() => setAttachSheetOpen((v) => !v)}
                    disabled={uploading || locating || sending}
                    aria-expanded={attachSheetOpen}
                    aria-label="Ajouter une pièce jointe (document, caméra, photo, localisation)"
                    className={`pj-interactive flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-60 ${
                      attachSheetOpen
                        ? "bg-slate-900 text-white shadow-sm"
                        : "bg-slate-100 text-slate-700 ring-1 ring-slate-200/80 hover:bg-slate-200/80"
                    }`}
                  >
                    {uploading || locating ? (
                      <Loader2 size={18} aria-hidden="true" className="animate-spin" />
                    ) : (
                      <Plus
                        size={20}
                        aria-hidden="true"
                        className={`transition-transform duration-200 ${attachSheetOpen ? "rotate-45" : ""}`}
                      />
                    )}
                  </button>

                  <textarea
                    rows={1}
                    maxLength={2000}
                    aria-label="Message à envoyer"
                    className="max-h-28 min-h-11 flex-1 resize-none rounded-full border border-slate-200/85 bg-slate-100/85 px-4 py-2.5 text-base text-slate-900 placeholder:text-slate-500 outline-none transition-[background-color,border-color,box-shadow] duration-200 focus:border-client-400 focus:bg-white focus:ring-2 focus:ring-client-100 sm:text-sm"
                    placeholder="Écrire un message…"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (msgError) setMsgError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />

                  <button
                    type="button"
                    aria-label="Envoyer le message"
                    onClick={() => void send()}
                    disabled={!canSend}
                    className="pj-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-client-600 to-client-700 text-white shadow-[0_3px_12px_-3px_rgba(30,64,175,0.5)] hover:brightness-105 disabled:opacity-45"
                  >
                    {sending ? (
                      <Loader2 size={18} aria-hidden="true" className="animate-spin" />
                    ) : (
                      <Send size={17} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : conversations.length > 0 ? (
            <div className="soft-card hidden h-[calc(100dvh-10rem)] items-center justify-center bg-gradient-to-b from-white to-slate-50/70 p-8 text-center md:flex">
              <div className="max-w-xs space-y-3">
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-client-50 text-client-600 shadow-xs ring-1 ring-client-100">
                  <MessageCircle size={28} aria-hidden="true" />
                </span>
                <p className="font-display text-base font-bold text-slate-900">
                  Sélectionnez une conversation
                </p>
                <p className="text-sm leading-relaxed text-slate-500">
                  Choisissez un échange à gauche pour discuter en temps réel, partager des photos,
                  des documents ou votre position GPS.
                </p>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {preview && (
        <Lightbox
          images={[{ src: preview.src, alt: preview.alt }]}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
