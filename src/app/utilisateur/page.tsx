"use client";

import { Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AppShell, { useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { formatLastSeen, useUserPresence } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Empty } from "@/components/ui";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import { useBodyScrollLock, useFocusTrap } from "@/lib/use-focus-trap";
import { safeImageSrc } from "@/lib/validation";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Eye,
  Flag,
  MapPin,
  MessageCircle,
  Pencil,
  RotateCcw,
  ShieldCheck,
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
    <div role="status" aria-label="Chargement du profil" className="mx-auto max-w-4xl space-y-5">
      <div className="pj-skeleton h-9 w-28 rounded-2xl" />
      <div className="pj-skeleton h-48 rounded-3xl" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="pj-skeleton h-24 rounded-3xl" />
        <div className="pj-skeleton h-24 rounded-3xl" />
        <div className="pj-skeleton h-24 rounded-3xl" />
      </div>
      <div className="pj-skeleton h-24 rounded-3xl" />
    </div>
  );
}

export default function UtilisateurPage() {
  return (
    <AppShell space="client" allowAnySpace title="Profil utilisateur">
      <Suspense fallback={<PublicProfileSkeleton />}>
        <PublicProfileContent />
      </Suspense>
    </AppShell>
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
  const userPresence = useUserPresence(id);
  const reportTitleId = useId();
  const reportModalRef = useRef<HTMLDivElement>(null);
  const reqIdRef = useRef(0);

  useFocusTrap(reportModalRef, Boolean(showReport && user), () => setShowReport(false));
  useBodyScrollLock(Boolean(showReport && user));

  const userId = me?.user?.id;
  const needsVerify = me?.emailVerificationRequired;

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
  const isSelf = Boolean(user && me.user.id === user.id);
  const safeAvatar = safeImageSrc(user?.avatar);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackButton fallbackHref={fallbackHome} label="Retour" />
        {isSelf && (
          <Link
            href="/parametres/profil"
            className="pj-interactive inline-flex min-h-11 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Pencil size={14} aria-hidden="true" className="text-client-600" />
            Modifier mon profil
          </Link>
        )}
      </div>

      {error || !user ? (
        <div className="space-y-4 py-4">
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
                className="pj-btn min-h-11 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
              >
                <RotateCcw size={15} aria-hidden="true" /> Réessayer
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {isSelf && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-client-200 bg-client-50/80 px-4 py-3 text-xs font-semibold text-client-900">
              <span className="inline-flex items-center gap-2">
                <Eye size={15} aria-hidden="true" className="shrink-0 text-client-600" />
                Aperçu public : voici comment les autres membres voient votre profil.
              </span>
            </div>
          )}

          {/* Hero Card */}
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-5 text-white shadow-[var(--shadow-float-client)] sm:p-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl"
            />
            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                {safeAvatar ? (
                  <button
                    type="button"
                    onClick={() => setAvatarOpen(true)}
                    aria-label={`Agrandir la photo de ${user.name}`}
                    className="shrink-0 rounded-full ring-4 ring-white/25 transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    <Avatar name={user.name} src={safeAvatar} size="xl" presenceUserId={user.id} />
                  </button>
                ) : (
                  <div className="shrink-0 rounded-full ring-4 ring-white/25">
                    <Avatar name={user.name} size="xl" presenceUserId={user.id} />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                    <UserRound size={12} aria-hidden="true" />
                    Client ProxyJob
                  </span>
                  <span className="text-xs font-medium text-client-100/90">
                    {userPresence.online
                      ? "En ligne"
                      : userPresence.lastSeen
                        ? `Vu ${formatLastSeen(userPresence.lastSeen)}`
                        : "Hors ligne"}
                  </span>
                </div>

                <h1 className="truncate font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  {user.name}
                </h1>

                {user.city && (
                  <p className="inline-flex items-center gap-1.5 text-sm font-medium text-client-100">
                    <MapPin size={15} aria-hidden="true" />
                    <span>{user.city}</span>
                  </p>
                )}

                {user.proxyjob_id && (
                  <ProxyJobIdBadge
                    proxyjobId={user.proxyjob_id}
                    variant="inverted"
                    className="mt-1 w-full sm:w-auto"
                  />
                )}
              </div>
            </div>

            {!isSelf && (
              <div className="relative mt-5 flex flex-col gap-2.5 border-t border-white/15 pt-5 sm:flex-row sm:items-center">
                <Link
                  href={`/messagerie?with=${encodeURIComponent(user.id)}`}
                  className="pj-btn min-h-11 flex-1 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-client-700 hover:bg-client-50 sm:flex-initial"
                >
                  <MessageCircle size={17} aria-hidden="true" /> Envoyer un message
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setReportError("");
                    setShowReport(true);
                  }}
                  className="pj-btn min-h-11 rounded-2xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-semibold text-white hover:bg-white/20 sm:ml-auto"
                >
                  <Flag size={15} aria-hidden="true" /> Signaler
                </button>
              </div>
            )}
          </section>

          {/* Indicateurs publics */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="soft-card flex items-center gap-3.5 p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                <ClipboardList size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-xl font-bold text-slate-900 tabular-nums">
                  {user.openOffersCount}
                </p>
                <p className="text-xs font-medium text-slate-600">
                  Demande{user.openOffersCount > 1 ? "s" : ""} ouverte{user.openOffersCount > 1 ? "s" : ""}
                </p>
              </div>
            </div>

            <div className="soft-card flex items-center gap-3.5 p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <CheckCircle2 size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-xl font-bold text-slate-900 tabular-nums">
                  {user.completedOffersCount}
                </p>
                <p className="text-xs font-medium text-slate-600">
                  Prestation{user.completedOffersCount > 1 ? "s" : ""} validée{user.completedOffersCount > 1 ? "s" : ""}
                </p>
              </div>
            </div>

            <div className="soft-card flex items-center gap-3.5 p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-artisan-100 text-amber-800">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-slate-900">Membre actif</p>
                <p className="text-xs font-medium text-slate-600">
                  Compte identifié sur ProxyJob
                </p>
              </div>
            </div>
          </section>

          {reportMsg && (
            <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              {reportMsg}
            </p>
          )}

          {/* Carte Confiance & Confidentialité */}
          <section className="soft-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Confidentialité &amp; confiance
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Les coordonnées personnelles (téléphone, e-mail) ne sont jamais exposées sur le profil public. Échangez via la messagerie intégrée ProxyJob.
                </p>
              </div>
            </div>
            <Link
              href="/securite"
              className="pj-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Conseils sécurité <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </section>
        </>
      )}

      {avatarOpen && safeAvatar && (
        <Lightbox images={[{ src: safeAvatar, alt: user!.name }]} onClose={() => setAvatarOpen(false)} />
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
              <h3 id={reportTitleId} className="font-display text-base font-bold text-slate-900">
                Signaler {user.name}
              </h3>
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
                className="pj-btn mt-3 min-h-11 w-full rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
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
