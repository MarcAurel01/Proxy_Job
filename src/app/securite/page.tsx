"use client";

import Link from "next/link";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Heart,
  HeartHandshake,
  Lightbulb,
  MapPin,
  MessageSquareText,
  Scale,
  ShieldCheck,
} from "lucide-react";

function Section({
  icon: Icon,
  color,
  title,
  children,
}: {
  icon: typeof ShieldCheck;
  color: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="soft-card-hover p-5 sm:p-6">
      <div className="mb-3.5 flex items-center gap-3">
        <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${color}`}>
          <Icon size={20} />
        </span>
        <h2 className="font-display text-base font-extrabold text-slate-900">{title}</h2>
      </div>
      <div className="space-y-2.5 text-sm leading-relaxed text-slate-600">{children}</div>
    </section>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <CheckCircle2 size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />
      <span>{children}</span>
    </li>
  );
}

export default function SecuritePage() {
  return (
    <SessionProvider>
      <SecuriteContent />
    </SessionProvider>
  );
}

function SecuriteContent() {
  const { me, loading } = useSession();
  const isAuthenticated = Boolean(me && !me.emailVerificationRequired);
  const homeHref = isAuthenticated && me
    ? me.spaces.includes("client")
      ? "/client"
      : me.spaces.includes("artisan")
        ? "/artisan"
        : "/profil"
    : "/bienvenue";

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-3 sm:px-6">
          <BackButton fallbackHref={homeHref} />
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/images/proxyjob-icon.webp" alt="" width={30} height={30} className="h-7.5 w-7.5 shrink-0 object-contain" />
            <h1 className="truncate font-display text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
              Mise en garde ProxyJob
            </h1>
          </div>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6 sm:py-8">
        <div className="rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-6 text-white shadow-[var(--shadow-float-client)] sm:p-7">
          <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-white p-2.5 shadow-md ring-4 ring-white/20">
              <img
                src="/images/proxyjob-square.webp"
                alt="Logo ProxyJob"
                width={84}
                height={84}
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <p className="inline-flex items-center gap-2 text-lg font-extrabold">
                <AlertTriangle size={20} className="text-artisan-400" />
                {isAuthenticated ? "Conseils de sécurité ProxyJob" : "Bienvenue sur ProxyJob"}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-client-100">
                ProxyJob facilite la mise en relation entre les clients et les jobeurs de proximité. Pour garantir une
                expérience <strong>sécurisée</strong>, <strong>transparente</strong> et <strong>fiable</strong> pour
                tous, prenez connaissance des recommandations suivantes.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Section icon={ShieldCheck} color="bg-client-50 text-client-600" title="Sécurité et confiance">
            <p className="font-bold text-slate-800">Vérifiez toujours le profil du jobeur</p>
            <p className="text-slate-500">Avant de faire appel à un prestataire ou à une entreprise :</p>
            <ul className="space-y-2">
              <Li>Lisez les avis laissés par les autres utilisateurs</Li>
              <Li>Vérifiez son expérience et son portfolio</Li>
              <Li>Consultez son historique de prestations réalisées</Li>
            </ul>
          </Section>

          <Section icon={Lightbulb} color="bg-artisan-100 text-amber-800" title="Décrivez clairement votre besoin">
            <p className="text-slate-500">Pour obtenir les meilleurs résultats :</p>
            <ul className="space-y-2">
              <Li>Rédigez une description précise</Li>
              <Li>Ajoutez des photos lorsque cela est possible</Li>
              <Li>Précisez votre budget</Li>
              <Li>Mentionnez les contraintes importantes</Li>
            </ul>
            <p className="rounded-2xl bg-artisan-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
              Une demande détaillée augmente vos chances de recevoir des propositions adaptées.
            </p>
          </Section>

          <Section icon={MessageSquareText} color="bg-client-50 text-client-600" title="Utilisez la messagerie ProxyJob">
            <p className="text-slate-500">
              Nous vous recommandons fortement de conserver vos échanges sur la plateforme. Cela permet :
            </p>
            <ul className="space-y-2">
              <Li>De garder une trace claire des discussions</Li>
              <Li>De suivre chaque étape de validation de la prestation</Li>
              <Li>De faciliter le traitement des litiges</Li>
            </ul>
          </Section>

          <Section icon={Camera} color="bg-artisan-100 text-amber-800" title="Conservez des preuves">
            <p className="text-slate-500">Pour les travaux physiques, nous recommandons :</p>
            <ul className="space-y-2">
              <Li>De prendre des photos avant l&apos;intervention</Li>
              <Li>De prendre des photos après l&apos;intervention</Li>
              <Li>De conserver les devis et factures</Li>
            </ul>
            <p className="rounded-2xl bg-artisan-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
              Ces éléments restent précieux en cas de désaccord.
            </p>
          </Section>

          <Section icon={HeartHandshake} color="bg-emerald-50 text-emerald-700" title="Respect et professionnalisme">
            <p className="text-slate-500">Tous les utilisateurs s&apos;engagent à :</p>
            <ul className="space-y-2">
              <Li>Respecter les autres membres</Li>
              <Li>Communiquer avec courtoisie</Li>
              <Li>Fournir des informations exactes</Li>
              <Li>Respecter leurs engagements</Li>
            </ul>
            <p className="rounded-2xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              Les comportements abusifs peuvent entraîner la suspension ou la suppression définitive du compte.
            </p>
          </Section>

          <Section icon={MapPin} color="bg-client-50 text-client-600" title="Informations de localisation">
            <p>
              ProxyJob utilise votre position géographique afin d&apos;améliorer la pertinence des résultats de
              proximité. Votre localisation est utilisée uniquement dans le cadre du fonctionnement de la plateforme,
              conformément à notre politique de confidentialité.
            </p>
          </Section>
        </div>

        <Section icon={Scale} color="bg-slate-100 text-slate-700" title="Limitation de responsabilité">
          <p>
            ProxyJob est une plateforme de mise en relation entre utilisateurs. Les jobeurs, entreprises et clients
            restent seuls responsables :
          </p>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Li>Des informations qu&apos;ils publient</Li>
            <Li>Des accords qu&apos;ils concluent</Li>
            <Li>Des prestations réalisées</Li>
            <Li>Des paiements effectués hors de la plateforme</Li>
          </ul>
          <p className="rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-600">
            Les informations de ProxyJob ne constituent pas une garantie absolue de compétence, de qualité ou
            d&apos;intégrité.
          </p>
        </Section>

        <div className="rounded-3xl border border-artisan-300/90 bg-gradient-to-br from-artisan-300 via-artisan-400 to-artisan-500 p-6 text-slate-950 shadow-[var(--shadow-float-artisan)]">
          <p className="inline-flex items-center gap-2 font-display text-base font-extrabold">
            <Lightbulb size={19} aria-hidden="true" /> Conseil ProxyJob
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-900">
            La meilleure expérience est obtenue lorsque la confiance, la transparence et la communication sont au
            rendez-vous. Consultez les profils, comparez les propositions, échangez clairement et laissez un avis
            après chaque prestation.
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-extrabold text-slate-950">
            <Heart size={16} aria-hidden="true" className="fill-client-600 text-client-600" /> Merci de faire partie de l&apos;aventure ProxyJob
          </p>
        </div>

        {/* Uniquement affiché pour les visiteurs non connectés */}
        {!loading && !isAuthenticated && (
          <div className="flex justify-center pt-2">
            <Link
              href="/bienvenue"
              className="pj-btn inline-flex min-h-12 items-center gap-2 rounded-2xl bg-client-600 px-6 py-3 text-sm font-bold text-white shadow-md hover:bg-client-700"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Revenir sur ProxyJob
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
