"use client";

import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { CURRENCY_OPTIONS } from "@/lib/currency";
import { useCurrency } from "@/lib/use-currency";
import {
  ChevronRight,
  Coins,
  HelpCircle,
  LockKeyhole,
  Mail,
  MessageSquareHeart,
  Phone,
  Settings,
  ShieldCheck,
  UserPen,
} from "lucide-react";

export default function ParametresPage() {
  return (
    <AppShell space="client" allowAnySpace hideHeader title="Paramètres">
      <ParametresHubView />
    </AppShell>
  );
}

function ParametresHubView() {
  const { me } = useSession();
  const activeCurrency = useCurrency();

  if (!me || me.emailVerificationRequired) return null;

  const currencyOption = CURRENCY_OPTIONS.find((opt) => opt.code === activeCurrency);
  const currencyLabel = currencyOption
    ? `${currencyOption.symbol} · ${currencyOption.shortLabel}`
    : activeCurrency;

  const items = [
    {
      href: "/parametres/profil",
      icon: UserPen,
      title: "Profil & localisation",
      description: "Photo, nom complet, bio, ville et position GPS",
      meta: [me.user.name, me.user.city].filter(Boolean).join(" · "),
    },
    {
      href: "/parametres/devise",
      icon: Coins,
      title: "Devise d'affichage",
      description: "Choisissez la devise affichée pour vos budgets et tarifs",
      meta: currencyLabel,
    },
    {
      href: "/parametres/telephone",
      icon: Phone,
      title: "Téléphone & SMS OTP",
      description: "Ajouter, modifier ou vérifier votre numéro par code SMS",
      meta: me.user.phone || "Aucun numéro enregistré",
    },
    {
      href: "/parametres/email",
      icon: Mail,
      title: "Adresse e-mail",
      description: "Modifier votre adresse e-mail de contact et de connexion",
      meta: me.user.email || "Aucune adresse e-mail associée",
    },
    {
      href: "/parametres/mot-de-passe",
      icon: LockKeyhole,
      title: "Mot de passe",
      description: "Recevoir un lien sécurisé pour réinitialiser votre mot de passe",
      meta: "Réinitialisation sécurisée par e-mail",
    },
    {
      href: "/parametres/avis",
      icon: MessageSquareHeart,
      title: "Avis et recommandations",
      description: "Noter ProxyJob, proposer une idée ou signaler un bug à l'équipe",
      meta: "Envoyé directement à l'espace Admin",
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeroHeader
        title="Paramètres"
        subtitle="Sélectionnez une rubrique pour modifier vos informations et préférences"
        icon={Settings}
        tone="settings"
        backHref="/profil"
        backLabel="Mon compte"
      />

      {me.user.proxyjob_id && (
        <section className="soft-card space-y-2 p-4 sm:p-5">
          <ProxyJobIdBadge proxyjobId={me.user.proxyjob_id} />
          <p className="text-xs leading-relaxed text-slate-600">
            Cet identifiant numérique officiel est permanent et commun à vos espaces Client et Jobeur.
          </p>
        </section>
      )}

      <section aria-label="Rubriques des paramètres" className="soft-card divide-y divide-slate-100 overflow-hidden">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-h-18 items-center gap-3.5 px-4 py-4 transition-colors duration-200 hover:bg-slate-50/90 sm:px-5"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 transition-colors duration-200 group-hover:bg-client-50 group-hover:text-client-600">
                <Icon size={19} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-slate-900 sm:text-base">
                  {item.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">{item.description}</p>
                {item.meta && (
                  <p className="mt-1 truncate text-xs font-medium text-slate-500 tabular-nums">
                    {item.meta}
                  </p>
                )}
              </div>
              <ChevronRight
                size={18}
                aria-hidden="true"
                className="shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-client-600"
              />
            </Link>
          );
        })}
      </section>

      <section aria-label="Autres ressources" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/securite"
          className="soft-card-hover flex items-center gap-3 p-4"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold text-slate-900">Sécurité</p>
            <p className="text-xs text-slate-600">Conseils et bonnes pratiques</p>
          </div>
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
        </Link>

        <Link
          href="/aide"
          className="soft-card-hover flex items-center gap-3 p-4"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600">
            <HelpCircle size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold text-slate-900">Aide</p>
            <p className="text-xs text-slate-600">Guide pas à pas de ProxyJob</p>
          </div>
          <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
        </Link>
      </section>
    </div>
  );
}
