"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Avatar, Empty, Spinner } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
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
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [thread, setThread] = useState<Msg[]>([]);
  const [other, setOther] = useState<{ id: string; name: string } | null>(null);
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [msgError, setMsgError] = useState("");
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!sessionLoading && !me) {
      window.location.href = "/auth";
    }
  }, [sessionLoading, me]);

  const loadConversations = useCallback(async () => {
    const res = await api<{ conversations: Conversation[] }>("/api/messages");
    setConversations(res.conversations);
    setLoading(false);
  }, []);

  const loadThread = useCallback(async (id: string) => {
    const res = await api<{ thread: Msg[]; other: { id: string; name: string } | null }>(
      `/api/messages?with=${id}`
    );
    setThread(res.thread);
    setOther(res.other);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadConversations();
    if (withId) {
      loadThread(withId).then(() => refresh());
    }
  }, [withId, loadThread, loadConversations, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.length]);

  if (sessionLoading || loading) return <Spinner />;
  if (!me) return null;

  const fallbackHome = me.spaces.includes("client") ? "/client" : "/artisan";

  async function send() {
    if ((!text.trim() && !pendingImage) || !withId) return;
    setMsgError("");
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
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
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
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50 md:hidden"
              >
                <ArrowLeft size={19} />
              </button>
              <BackButton fallbackHref={fallbackHome} label="Retour à l'accueil" />
              {other && (
                <div className="flex items-center gap-2.5">
                  <Avatar name={other.name} src={(other as { avatar?: string | null }).avatar} size="sm" />
                  <p className="font-extrabold text-slate-900">{other.name}</p>
                </div>
              )}
            </>
          ) : (
            <>
              <BackButton fallbackHref={fallbackHome} />
              <p className="text-lg font-extrabold text-slate-900">
                Messages <span className="ml-1 text-sm font-semibold text-slate-400">/ Messagerie</span>
              </p>
            </>
          )}
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 gap-4 px-4 pb-6 pt-4 sm:px-6 md:grid-cols-12">
        {/* Liste conversations (toujours visible sur desktop/tablette, ou sur mobile quand !withId) */}
        <section className={`${withId ? "hidden md:block" : "block"} space-y-2.5 md:col-span-5`}>
          {conversations.length === 0 ? (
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
                  href={`/messagerie?with=${c.otherId}`}
                  className={`flex items-center gap-3 rounded-3xl border p-3.5 shadow-xs transition-transform active:scale-[0.98] ${
                    active ? "border-client-300 bg-client-50/70" : "border-slate-200/80 bg-white hover:bg-slate-50"
                  }`}
                >
                  <Avatar name={c.otherName} src={c.otherAvatar} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-extrabold text-slate-900">{c.otherName}</p>
                      <p className="text-[11px] font-medium text-slate-400">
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
            <div className="soft-card flex h-[calc(100dvh-10.5rem)] flex-col p-3.5 sm:p-4">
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
                            className="block w-full"
                          >
                            <img
                              src={m.imageUrl}
                              alt="Photo envoyée"
                              loading="lazy"
                              className="mb-1.5 max-h-56 w-full rounded-xl object-cover transition-transform active:scale-[0.98]"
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
                  <img src={pendingImage} alt="Photo à envoyer" className="h-12 w-12 rounded-xl object-cover" />
                  <p className="flex-1 text-xs font-semibold text-slate-500">Photo prête à être envoyée</p>
                  <button
                    type="button"
                    aria-label="Retirer la photo"
                    onClick={() => setPendingImage("")}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}

              <div className="mt-2.5 flex items-center gap-2 border-t border-slate-100 pt-2.5">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={attachImage} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition-transform active:scale-90 disabled:opacity-60"
                  aria-label="Joindre une photo"
                >
                  {uploading ? <Loader2 size={17} className="animate-spin" /> : <ImageIcon size={17} />}
                </button>
                <input
                  aria-label="Message à envoyer"
                  className="min-h-11 flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-client-500 focus:bg-white"
                  placeholder="Écrivez votre message…"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && send()}
                />
                <button
                  type="button"
                  aria-label="Envoyer le message"
                  onClick={send}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white shadow-xs transition-transform active:scale-90"
                >
                  <Send size={17} />
                </button>
              </div>
            </div>
          ) : conversations.length > 0 ? (
            <div className="soft-card hidden h-[calc(100dvh-10.5rem)] items-center justify-center p-8 text-center md:flex">
              <div className="max-w-xs space-y-2">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                  <MessageCircle size={26} />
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
