"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { PresenceBadge } from "@/components/PresenceBadge";
import { Avatar, Empty, SkeletonList, Spinner } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api, peekApi } from "@/lib/api-client";
import type { Conversation } from "@/lib/types";
import { fileToDataUrl } from "@/lib/image";
import { ArrowLeft, ImageIcon, Loader2, MessageCircle, Send, X } from "lucide-react";

type Msg = {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
};

type Peer = { id: string; name: string; avatar?: string | null };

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
  const [thread, setThread] = useState<Msg[]>([]);
  const [other, setOther] = useState<Peer | null>(null);
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [msgError, setMsgError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(() => !(!withId && initConv));
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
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
      const res = await api<{ thread: Msg[]; other: Peer | null }>(
        `/api/messages?with=${encodeURIComponent(id)}`
      );
      setThread(res.thread);
      setOther(res.other);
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
    }
  }, [sessionLoading, myUid, withId, loadThread, loadConversations, refresh]);

  // Abonnement temps réel Firestore aux messages reçus & envoyés
  useEffect(() => {
    if (!myUid) return;
    let initialRecv = true;
    let initialSent = true;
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
    return () => {
      u1();
      u2();
    };
  }, [myUid, withId, loadConversations, loadThread, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.length]);

  if (sessionLoading) return <Spinner />;
  if (!me) return null;

  const fallbackHome = me.spaces.includes("client") ? "/client" : "/artisan";

  async function send() {
    if (sending || (!text.trim() && !pendingImage) || !withId) return;
    setMsgError("");
    setSending(true);
    const t = text;
    const img = pendingImage;
    setText("");
    setPendingImage("");
    try {
      await api("/api/messages", {
        method: "POST",
        body: JSON.stringify({ to: withId, content: t, imageUrl: img }),
      });
      await Promise.all([loadThread(withId), loadConversations()]);
    } catch (e) {
      setText(t);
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

  return (
    <div className="flex min-h-dvh flex-col bg-[#F8FAFC]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-2.5 px-4 py-3 sm:px-6">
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
                <BackButton fallbackHref={fallbackHome} label="Retour à l'accueil" />
              </span>
              {other ? (
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={other.name} src={other.avatar} size="sm" />
                  <div className="min-w-0">
                    <h1 className="truncate text-base font-extrabold text-slate-900">{other.name}</h1>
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
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-4 px-4 pb-6 pt-4 sm:px-6 md:grid-cols-12">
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

        {/* Liste conversations */}
        <section className={`${withId ? "hidden md:block" : "block"} space-y-2.5 md:col-span-5`}>
          {loading ? (
            <SkeletonList count={3} />
          ) : conversations.length === 0 ? (
            <Empty
              icon={MessageCircle}
              tone="client"
              title="Aucune conversation"
              text="Contactez un jobeur ou un client depuis un profil ou une demande."
            />
          ) : (
            conversations.map((c) => {
              const active = c.otherId === withId;
              return (
                <Link
                  key={c.otherId}
                  href={`/messagerie?with=${encodeURIComponent(c.otherId)}`}
                  className={`flex items-center gap-3 rounded-3xl border p-3.5 shadow-xs transition-transform active:scale-[0.98] ${
                    active ? "border-client-300 bg-client-50/70" : "border-slate-200/80 bg-white hover:bg-slate-50"
                  }`}
                >
                  <Avatar name={c.otherName} src={c.otherAvatar} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate font-extrabold text-slate-900">{c.otherName}</p>
                        <PresenceBadge userId={c.otherId} />
                      </div>
                      <p className="shrink-0 text-[11px] font-medium text-slate-400">
                        {new Date(c.lastAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
                      </p>
                    </div>
                    <p className={`truncate text-sm ${c.unread > 0 ? "font-bold text-slate-800" : "text-slate-500"}`}>
                      {c.lastContent}
                    </p>
                  </div>
                  {c.unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                      {c.unread}
                    </span>
                  )}
                </Link>
              );
            })
          )}
        </section>

        {/* Fil de conversation */}
        <section className={`${withId ? "block" : "hidden md:block"} md:col-span-7`}>
          {withId ? (
            <div className="soft-card flex h-[calc(100dvh-7.5rem)] flex-col p-3.5 sm:p-4 md:h-[calc(100dvh-8.5rem)]">
              <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                {thread.length === 0 && (
                  <p className="pt-10 text-center text-sm text-slate-400">
                    Démarrez la conversation avec {other?.name ?? "cet utilisateur"}.
                  </p>
                )}
                {thread.map((m) => {
                  const mine = m.senderId === me.user.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                          mine ? "rounded-br-sm bg-client-600 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800"
                        }`}
                      >
                        {m.imageUrl && (
                          <button
                            type="button"
                            aria-label="Agrandir la photo"
                            onClick={() => setPreview({ src: m.imageUrl as string, alt: "Photo de la conversation" })}
                            className="mb-1.5 block aspect-video w-56 max-w-full overflow-hidden rounded-xl bg-black/10"
                          >
                            <img
                              src={m.imageUrl}
                              alt="Photo envoyée"
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform active:scale-[0.98]"
                            />
                          </button>
                        )}
                        {m.content && <span>{m.content}</span>}
                        <p className={`mt-1 text-[10px] ${mine ? "text-client-200" : "text-slate-400"}`}>
                          {new Date(m.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {msgError && (
                <p role="alert" className="mt-2 rounded-2xl bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-600">
                  {msgError}
                </p>
              )}

              {pendingImage && (
                <div className="mt-2 flex items-center gap-2 rounded-2xl bg-slate-50 p-2">
                  <img src={pendingImage} alt="Photo à envoyer" width={48} height={48} className="h-12 w-12 rounded-xl object-cover" />
                  <p className="flex-1 text-xs font-semibold text-slate-500">Photo prête à être envoyée</p>
                  <button
                    type="button"
                    aria-label="Retirer la photo"
                    onClick={() => setPendingImage("")}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2.5">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={attachImage} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || sending}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition-transform active:scale-90 disabled:opacity-60"
                  aria-label="Joindre une photo"
                >
                  {uploading ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <ImageIcon size={17} aria-hidden="true" />}
                </button>
                <input
                  aria-label="Message à envoyer"
                  className="min-h-11 flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-client-500 focus:bg-white"
                  placeholder="Écrivez votre message…"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) send();
                  }}
                />
                <button
                  type="button"
                  aria-label="Envoyer le message"
                  onClick={send}
                  disabled={sending || (!text.trim() && !pendingImage)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white shadow-xs transition-transform active:scale-90 disabled:opacity-50"
                >
                  {sending ? <Loader2 size={17} aria-hidden="true" className="animate-spin" /> : <Send size={17} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ) : conversations.length > 0 ? (
            <div className="soft-card hidden h-[calc(100dvh-8.5rem)] items-center justify-center p-8 text-center md:flex">
              <div className="max-w-xs space-y-2">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                  <MessageCircle size={26} aria-hidden="true" />
                </span>
                <p className="font-extrabold text-slate-800">Sélectionnez une conversation</p>
                <p className="text-sm text-slate-500">Choisissez un échange dans la liste à gauche pour afficher les messages.</p>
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
