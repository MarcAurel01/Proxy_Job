"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Empty } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import { useBodyScrollLock, useFocusTrap } from "@/lib/use-focus-trap";
import { safeImageSrc } from "@/lib/validation";
import {
  CheckCircle2,
  ClipboardList,
  Flag,
  MapPin,
  MessageCircle,
  RotateCcw,
  UserRound,
  X,
} from "lucide-react";

type PublicUser = {
  id: string;
  proxyjob_id?: string;
  name: string;
  avatar: string;
  city: string;
  isArtisan: boolean;
  activity: string;
  openOffersCount: number;
  completedOffersCount: number;
};

function PublicProfileSkeleton() {
  return (
    <div role="status" aria-label="Chargement du profil" className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="pj-skeleton h-9 w-40 rounded-2xl" />
          <div className="pj-skeleton h-8 w-8 rounded-xl" />
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        <div className="pj-skeleton h-40 rounded-3xl" />
        <div className="grid grid-cols-2 gap-3">
          <div className="pj-skeleton h-28 rounded-3xl" />
          <div className="pj-skeleton h-28 rounded-3xl" />
        </div>
      </div>
    </div>
  );
}

import { Suspense } from "react";

export default function UtilisateurPage() {
  return (
    <SessionProvider>
      <Suspense fallback={<PublicProfileSkeleton />}>
        <PublicProfileContent />
      </Suspense>
    </SessionProvider>
  );
}

function PublicProfileContent() {
  const { me, loading: sessionLoading } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reason, setReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMsg, setReportMsg] = useState("");
  const [reportError, setReportError] = useState("");
  const reportTitleId = useId();
  const reportModalRef = useRef<HTMLDivElement>(null);
  const reqIdRef = useRef(0);

  useFocusTrap(reportModalRef, Boolean(showReport && user), () => setShowReport(false));
  useBodyScrollLock(Boolean(showReport && user));

  const userId = me?.user?.id;
  const needsVerify = me?.emailVerificationRequired;

  useEffect(() => {
    if (!sessionLoading && (!userId || needsVerify)) {
      router.replace(needsVerify ? "/auth?verify=1" : "/auth");
    }
  }, [sessionLoading, userId, needsVerify, router]);

  const loadProfile = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    if (!id) {
      setError("Utilisateur introuvable.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    let redirecting = false;
    try {
      const res = await api<{ user: PublicUser }>(`/api/users/${encodeURIComponent(id)}`);
      if (reqId !== reqIdRef.current) return;
      if (res.user.isArtisan) {
        redirecting = true;
        router.replace(`/client/artisan?id=${encodeURIComponent(res.user.id)}`);
        return;
      }
      setUser(res.user);
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setError((e as Error).message || "Profil introuvable.");
    } finally {
      if (reqId === reqIdRef.current && !redirecting) setLoading(false);
    }
  }, [id, router]);

  useEffect(() => {
    if (sessionLoading || !userId || needsVerify) return;
    void loadProfile();
  }, [sessionLoading, userId, needsVerify, loadProfile]);

  async function sendReport() {
    if (!user || reportBusy) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 10) {
      setReportError("Décrivez le motif du signalement (10 caractères minimum).");
      return;
    }
    setReportBusy(true);
    setReportError("");
    try {
      await api("/api/report", {
        method: "POST",
        body: JSON.stringify({ reportedId: user.id, reason: cleanReason }),
      });
      setShowReport(false);
      setReason("");
      setReportMsg("Merci, votre signalement a bien été transmis.");
    } catch (e) {
      setReportError((e as Error).message || "Impossible d'envoyer le signalement.");
    } finally {
      setReportBusy(false);
    }
  }

  if (sessionLoading || loading) return <PublicProfileSkeleton />;
  if (!me || me.emailVerificationRequired) return null;

  const fallbackHome = me.spaces.includes("artisan") ? "/artisan" : "/client";

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref={fallbackHome} />
            <h1 className="font-display text-lg font-extrabold tracking-tight text-slate-900">Profil utilisateur</h1>
          </div>
          <Link href={fallbackHome} className="pj-interactive flex shrink-0 items-center rounded-xl p-1">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={28} height={28} className="h-7 w-7 object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-3xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {error || !user ? (
          <div className="space-y-4">
            <Empty
              icon={UserRound}
              tone="client"
              title="Profil introuvable"
              text={error || "Cet utilisateur n'est plus disponible."}
            />
            {id && error && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => void loadProfile()}
                  className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-700 shadow-xs hover:bg-slate-50"
                >
                  <RotateCcw size={15} aria-hidden="true" /> Réessayer
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <section className="rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-6 text-white shadow-[var(--shadow-float-client)]">
              <div className="flex flex-wrap items-center gap-4">
                {safeImageSrc(user.avatar) ? (
                  <button
                    type="button"
                    onClick={() => setAvatarOpen(true)}
                    aria-label={`Agrandir la photo de ${user.name}`}
                    className="rounded-full transition-transform active:scale-95"
                  >
                    <Avatar name={user.name} src={safeImageSrc(user.avatar)} size="xl" />
                  </button>
                ) : (
                  <Avatar name={user.name} size="xl" />
                )}

                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold">
                    Client ProxyJob
                  </span>
                  <h2 className="mt-2 truncate font-display text-2xl font-extrabold">{user.name}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-client-100">
                    <PresenceBadge userId={user.id} showLastSeen inverted />
                    {user.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={13} aria-hidden="true" /> {user.city}
                      </span>
                    )}
                  </div>
                  {user.proxyjob_id && (
                    <ProxyJobIdBadge
                      proxyjobId={user.proxyjob_id}
                      variant="inverted"
                      className="mt-3 w-full"
                    />
                  )}
                </div>
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3">
              <div className="soft-card-hover p-4 text-center">
                <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                  <ClipboardList size={18} aria-hidden="true" />
                </span>
                <p className="mt-2 font-display text-xl font-extrabold text-slate-900">{user.openOffersCount}</p>
                <p className="text-xs font-semibold text-slate-600">Demande(s) ouverte(s)</p>
              </div>
              <div className="soft-card-hover p-4 text-center">
                <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 size={18} aria-hidden="true" />
                </span>
                <p className="mt-2 font-display text-xl font-extrabold text-slate-900">{user.completedOffersCount}</p>
                <p className="text-xs font-semibold text-slate-600">Prestation(s) validée(s)</p>
              </div>
            </section>

            {reportMsg && (
              <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                {reportMsg}
              </p>
            )}

            {me.user.id !== user.id && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Link
                  href={`/messagerie?with=${encodeURIComponent(user.id)}`}
                  className="pj-btn min-h-12 rounded-2xl bg-client-600 px-5 py-3 text-sm font-bold text-white hover:bg-client-700"
                >
                  <MessageCircle size={17} aria-hidden="true" /> Envoyer un message
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setReportError("");
                    setShowReport(true);
                  }}
                  className="pj-btn min-h-12 rounded-2xl border border-red-200 bg-red-50/80 px-5 py-3 text-sm font-bold text-red-700 hover:bg-red-100"
                >
                  <Flag size={16} aria-hidden="true" /> Signaler cet utilisateur
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {avatarOpen && safeImageSrc(user?.avatar) && (
        <Lightbox images={[{ src: safeImageSrc(user?.avatar), alt: user!.name }]} onClose={() => setAvatarOpen(false)} />
      )}

      {showReport && user && (
        <div
          ref={reportModalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={reportTitleId}
          onClick={() => setShowReport(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
        >
          <div onClick={(e) => e.stopPropagation()} className="animate-pj-slide max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 id={reportTitleId} className="font-display text-base font-extrabold text-slate-900">Signaler {user.name}</h3>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setShowReport(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {user.proxyjob_id && (
              <ProxyJobIdBadge
                proxyjobId={user.proxyjob_id}
                variant="compact"
                className="mb-3 w-full justify-between"
              />
            )}
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void sendReport();
              }}
            >
              <textarea
                aria-label="Motif du signalement"
                aria-invalid={Boolean(reportError)}
                minLength={10}
                maxLength={1000}
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reportError) setReportError("");
                }}
                placeholder="Décrivez le motif du signalement (10 caractères minimum)…"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-base outline-none focus:border-red-500 focus:bg-white focus:ring-2 focus:ring-red-100 sm:text-sm"
              />
              {reportError && (
                <p role="alert" className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {reportError}
                </p>
              )}
              <button
                type="submit"
                disabled={reportBusy || reason.trim().length < 10}
                className="pj-btn mt-3 min-h-11 w-full rounded-2xl bg-red-600 px-4 py-3 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {reportBusy ? "Envoi…" : "Envoyer le signalement"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
