"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { Avatar, Spinner, Empty } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import type { Conversation } from "@/lib/types";
import { fileToDataUrl } from "@/lib/image";
import { ArrowLeft, ImageIcon, Loader2, Send, X } from "lucide-react";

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
  // Réactif : cliquer sur une conversation change l&apos;URL → la discussion s&apos;ouvre.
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
    if (withId) {
      loadThread(withId).then(() => refresh());
    } else {
      loadConversations();
    }
  }, [withId, loadThread, loadConversations, refresh]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread.length]);

  if (sessionLoading || loading) return <Spinner />;
  if (!me) return null;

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
      await loadThread(withId);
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
    <div className="flex min-h-screen flex-col bg-gray-50">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-2 px-4 py-3">
          {withId ? (
            <>
              <button
                type="button"
                aria-label="Retour aux conversations"
                onClick={() => { router.push("/messagerie"); loadConversations(); }}
                className="flex h-11 w-11 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100"
              >
                <ArrowLeft size={20} />
              </button>
              {other && (
                <div className="flex items-center gap-2">
                  <Avatar name={other.name} src={(other as { avatar?: string | null }).avatar} size="sm" />
                  <p className="font-bold text-gray-900">{other.name}</p>
                </div>
              )}
            </>
          ) : (
            <p className="text-lg font-extrabold text-gray-900">
              Messages <span className="ml-1 text-sm font-semibold text-gray-400">/ Messagerie</span>
            </p>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-4 pt-4">
        {loading ? (
          <Spinner />
        ) : withId ? (
          <div className="flex h-[calc(100dvh-13rem)] flex-col rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {thread.length === 0 && (
                <p className="pt-10 text-center text-sm text-gray-400">
                  Démarrez la conversation avec {other?.name ?? "cet utilisateur"}.
                </p>
              )}
              {thread.map((m) => {
                const mine = m.senderId === me.user.id;
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm ${
                        mine ? "rounded-br-sm bg-client-600 text-white" : "rounded-bl-sm bg-gray-100 text-gray-800"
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
                            className="mb-1 max-h-52 w-full rounded-xl object-cover transition active:scale-[0.98]"
                          />
                        </button>
                      )}
                      {m.content && <span>{m.content}</span>}
                      <p className={`mt-0.5 text-[10px] ${mine ? "text-client-200" : "text-gray-400"}`}>
                        {new Date(m.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
            {msgError && (
              <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">
                {msgError}
              </p>
            )}
            {pendingImage && (
              <div className="mt-2 flex items-center gap-2 rounded-xl bg-gray-50 p-2">
                <img src={pendingImage} alt="Photo à envoyer" className="h-12 w-12 rounded-lg object-cover" />
                <p className="flex-1 text-xs font-semibold text-gray-500">Photo prête à être envoyée</p>
                <button
                  type="button"
                  aria-label="Retirer la photo"
                  onClick={() => setPendingImage("")}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-gray-400 hover:bg-gray-200"
                >
                  <X size={16} />
                </button>
              </div>
            )}
            <div className="mt-2 flex items-center gap-2 border-t border-gray-100 pt-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={attachImage} />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 text-gray-500 transition active:scale-90 disabled:opacity-60"
                aria-label="Joindre une photo"
              >
                {uploading ? <Loader2 size={17} className="animate-spin" /> : <ImageIcon size={17} />}
              </button>
              <input
                aria-label="Message à envoyer"
                className="flex-1 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-client-500"
                placeholder="Écrivez votre message…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
              />
              <button
                type="button"
                aria-label="Envoyer le message"
                onClick={send}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-client-600 text-white transition active:scale-90"
              >
                <Send size={17} />
              </button>
            </div>
          </div>
        ) : conversations.length === 0 ? (
          <Empty icon="💬" title="Aucune conversation" text="Contactez un artisan ou un client depuis un profil ou une demande." />
        ) : (
          <div className="space-y-2">
            {conversations.map((c) => (
              <Link
                key={c.otherId}
                href={`/messagerie?with=${c.otherId}`}
                className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3.5 shadow-sm transition active:scale-[0.98]"
              >
                <Avatar name={c.otherName} src={c.otherAvatar} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-gray-900">{c.otherName}</p>
                    <p className="text-[10px] text-gray-400">
                      {new Date(c.lastAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
                    </p>
                  </div>
                  <p className={`truncate text-sm ${c.unread > 0 ? "font-bold text-gray-800" : "text-gray-500"}`}>
                    {c.lastContent}
                  </p>
                </div>
                {c.unread > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                    {c.unread}
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}
      </main>

      {preview && (
        <Lightbox images={[{ src: preview.src, alt: preview.alt }]} onClose={() => setPreview(null)} />
      )}
    </div>
  );
}
