"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import { Lightbox } from "@/components/Lightbox";
import { PresenceBadge } from "@/components/PresenceBadge";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { Avatar, Badge } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { Space } from "@/lib/types";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Eye,
  HelpCircle,
  Home,
  KeyRound,
  LogOut,
  Settings,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";

export default function ProfilPage() {
  return (
    <SessionProvider>
      <ProfilView />
    </SessionProvider>
  );
}

function ProfilView() {
  const router = useRouter();
  const { me, loading: sessionLoading, loggingOut, refresh, logout } = useSession();

  const [activating, setActivating] = useState<Space | null>(null);
  const [spaceError, setSpaceError] = useState("");
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [avatarView, setAvatarView] = useState(false);

  useEffect(() => {
    if (!sessionLoading && (!me || me.emailVerificationRequired)) {
      router.replace(me?.emailVerificationRequired ? "/auth?verify=1" : "/auth");
    }
  }, [me, sessionLoading, router]);

  if (sessionLoading && !me) {
    return (
      <div role="status" aria-label="Chargement du compte" className="min-h-dvh bg-[var(--surface-canvas)]">
        <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="pj-skeleton h-9 w-36 rounded-2xl" />
            <div className="pj-skeleton h-8 w-8 rounded-xl" />
          </div>
        </header>
        <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
          <div className="pj-skeleton h-40 rounded-3xl" />
          <div className="pj-skeleton h-32 rounded-3xl" />
          <div className="pj-skeleton h-20 rounded-3xl" />
        </div>
      </div>
    );
  }
  if (!me || me.emailVerificationRequired) return null;

  const hasClient = me.spaces.includes("client");
  const hasArtisan = me.spaces.includes("artisan");
  const fallbackHref = hasClient ? "/client" : "/artisan";

  async function activateClientSpace() {
    if (activating) return;
    setSpaceError("");
    setActivating("client");
    try {
      await api("/api/spaces", { method: "POST", body: JSON.stringify({ space: "client" }) });
      await refresh();
      router.push("/client");
    } catch (e) {
      setSpaceError((e as Error).message || "Impossible d'activer l'espace Client.");
    } finally {
      setActivating(null);
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <BackButton fallbackHref={fallbackHref} />
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-900">Mon compte</h1>
          </div>
          <Link href={fallbackHref} className="pj-interactive flex shrink-0 items-center gap-2 rounded-xl p-1">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={28} height={28} className="h-7 w-7 object-contain" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {/* Identité */}
        <section className="rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-5 text-white shadow-[var(--shadow-float-client)] sm:p-6">
          <div className="flex flex-wrap items-center gap-4">
            {me.user.avatar ? (
              <button
                type="button"
                aria-label="Agrandir ma photo de profil"
                onClick={() => setAvatarView(true)}
                className="shrink-0 transition-transform active:scale-95"
              >
                <Avatar name={me.user.name} src={me.user.avatar} size="xl" />
              </button>
            ) : (
              <Avatar name={me.user.name} size="xl" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-lg font-bold sm:text-xl">{me.user.name}</p>
              <p className="truncate text-sm text-client-100">
                {me.user.email || me.user.phone || "Coordonnées non renseignées"}
              </p>
              {me.user.city && (
                <p className="mt-0.5 truncate text-xs font-medium text-client-100/90">{me.user.city}</p>
              )}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <PresenceBadge userId={me.user.id} inverted />
                {me.user.emailVerified && (
                  <Badge tone="yellow">
                    <CheckCircle2 size={12} aria-hidden="true" /> Email vérifié
                  </Badge>
                )}
                {me.user.phoneVerified && (
                  <Badge tone="yellow">
                    <CheckCircle2 size={12} aria-hidden="true" /> Téléphone vérifié
                  </Badge>
                )}
              </div>
            </div>
          </div>
          {me.user.proxyjob_id && (
            <ProxyJobIdBadge
              proxyjobId={me.user.proxyjob_id}
              variant="inverted"
              className="mt-4 w-full"
            />
          )}
          <div className="mt-3.5 flex flex-wrap gap-2">
            <Link
              href={
                hasArtisan
                  ? `/client/artisan?id=${encodeURIComponent(me.user.id)}`
                  : `/utilisateur?id=${encodeURIComponent(me.user.id)}`
              }
              className="pj-interactive inline-flex min-h-11 items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
            >
              <Eye size={15} aria-hidden="true" />
              Voir mon aperçu public
            </Link>
          </div>
        </section>

        {/* Espaces activés */}
        <section className="soft-card p-5">
          <h2 className="mb-3 font-display text-sm font-bold text-slate-900">Mes espaces activés</h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div
              className={`flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 ${
                hasClient ? "border-client-500 bg-client-50/70" : "border-slate-100 bg-slate-50 opacity-60"
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${hasClient ? "bg-client-600 text-white" : "bg-slate-200 text-slate-500"}`}>
                <Home size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Client</p>
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                  {hasClient ? (
                    <>
                      <CheckCircle2 size={11} className="text-client-600" aria-hidden="true" /> Activé
                    </>
                  ) : (
                    "Non activé"
                  )}
                </p>
              </div>
            </div>
            <div
              className={`flex items-center gap-2.5 rounded-2xl border-2 px-3.5 py-3 ${
                hasArtisan ? "border-artisan-500 bg-artisan-50" : "border-slate-100 bg-slate-50 opacity-60"
              }`}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${hasArtisan ? "bg-artisan-500 text-slate-950" : "bg-slate-200 text-slate-500"}`}>
                <Wrench size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Jobeur</p>
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                  {hasArtisan ? (
                    <>
                      <CheckCircle2 size={11} className="text-amber-700" aria-hidden="true" /> Activé
                    </>
                  ) : (
                    "Non activé"
                  )}
                </p>
              </div>
            </div>
          </div>

          {hasClient && hasArtisan && (
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <Users size={14} className="mt-0.5 shrink-0 text-client-600" aria-hidden="true" />
              <span>
                Vos deux espaces sont actifs : utilisez le bouton <ArrowLeftRight size={12} className="inline" aria-hidden="true" /> dans
                l&apos;en-tête pour basculer sans reconnexion.
              </span>
            </p>
          )}

          {hasClient && !hasArtisan && (
            <div className="mt-4 rounded-2xl border border-artisan-300 bg-artisan-50 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-slate-950">
                  <Wrench size={18} aria-hidden="true" />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Devenir Jobeur</p>
                  <p className="text-xs text-slate-600">
                    Proposez vos services à proximité avec le même compte.
                  </p>
                </div>
              </div>
              <Link
                href="/devenir-artisan"
                className="pj-btn mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-artisan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm hover:bg-artisan-400"
              >
                Configurer mon profil Jobeur <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          )}

          {hasArtisan && !hasClient && (
            <div className="mt-4 rounded-2xl border border-client-200 bg-client-50 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white">
                  <Home size={18} aria-hidden="true" />
                </span>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-900">Activer l&apos;espace Client</p>
                  <p className="text-xs text-slate-600">
                    Trouvez des jobeurs près de chez vous avec le même compte.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void activateClientSpace()}
                disabled={activating === "client"}
                className="pj-btn mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-client-700 disabled:opacity-60"
              >
                <KeyRound size={15} aria-hidden="true" /> {activating === "client" ? "Activation…" : "Activer mon espace Client"}
              </button>
            </div>
          )}

          {spaceError && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
              {spaceError}
            </p>
          )}

          {hasArtisan && (
            <Link
              href="/artisan/profil"
              className="pj-interactive mt-3.5 flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:-translate-y-0.5 hover:bg-slate-100 hover:shadow-xs"
            >
              <Wrench size={16} className="text-amber-700" aria-hidden="true" /> Gérer mon profil professionnel
            </Link>
          )}
        </section>

        {/* Page Paramètres dédiée */}
        <section>
          <Link href="/parametres" className="soft-card-hover flex items-center gap-3.5 p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
              <Settings size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-bold text-slate-900">Paramètres</p>
              <p className="text-xs text-slate-600">
                Profil, localisation, devise, téléphone, adresse e-mail et mot de passe
              </p>
            </div>
            <ArrowRight size={17} className="shrink-0 text-slate-500" aria-hidden="true" />
          </Link>
        </section>

        {/* Page Aide après Paramètres */}
        <section>
          <Link href="/aide" className="soft-card-hover flex items-center gap-3.5 p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600 ring-1 ring-client-100/80">
              <HelpCircle size={19} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-base font-bold text-slate-900">Aide</p>
              <p className="text-xs text-slate-600">
                Comprendre l&apos;interface ProxyJob et utiliser chaque fonctionnalité pas à pas
              </p>
            </div>
            <ArrowRight size={17} className="shrink-0 text-slate-500" aria-hidden="true" />
          </Link>
        </section>

        {me.isAdmin && (
          <section>
            <Link
              href="/admin"
              className="soft-card-hover flex items-center gap-3.5 border border-client-200/80 bg-client-50/40 p-5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-600 text-white">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-bold text-slate-900">
                  Administration ProxyJob
                </p>
                <p className="text-xs text-slate-600">
                  Rechercher un membre par identifiant PJ-XXXXXXXX, suivre les prestations et signalements
                </p>
              </div>
              <ArrowRight size={17} className="shrink-0 text-client-600" aria-hidden="true" />
            </Link>
          </section>
        )}

        {/* Tout en bas : Mise en garde & Déconnexion avec confirmation */}
        <section className="space-y-3 pt-2">
          <Link
            href="/securite"
            className="soft-card-hover flex items-center gap-3 rounded-3xl border border-emerald-200/80 bg-emerald-50/85 p-4"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <ShieldCheck size={20} aria-hidden="true" />
            </span>
            <div className="flex-1">
              <p className="text-sm font-semibold text-emerald-900">Mise en garde & conseils de sécurité</p>
              <p className="text-xs text-emerald-700">Lire les recommandations ProxyJob avant toute prestation</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-emerald-700" aria-hidden="true" />
          </Link>

          {confirmLogout ? (
            <div className="animate-pj-fade space-y-3 rounded-3xl border border-red-200 bg-red-50/90 p-4">
              <p className="text-center text-sm font-semibold text-red-800">
                Confirmer la déconnexion de votre compte ?
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  disabled={loggingOut}
                  className="pj-interactive min-h-11 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  disabled={loggingOut}
                  className="pj-btn min-h-11 rounded-2xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <LogOut size={15} className={loggingOut ? "animate-pulse" : ""} aria-hidden="true" />
                  {loggingOut ? "Déconnexion…" : "Confirmer"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              disabled={loggingOut}
              className="pj-interactive flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50 px-4 py-3.5 text-sm font-semibold text-red-700 hover:-translate-y-0.5 hover:bg-red-100/80 hover:shadow-xs disabled:opacity-60"
            >
              <LogOut size={16} aria-hidden="true" />
              Se déconnecter
            </button>
          )}
        </section>
      </main>

      {avatarView && me.user.avatar && (
        <Lightbox images={[{ src: me.user.avatar, alt: me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
