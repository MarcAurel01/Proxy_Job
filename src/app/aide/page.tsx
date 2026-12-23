"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SessionProvider, useSession } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";
import {
  ArrowLeftRight,
  Bell,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Coins,
  Compass,
  FolderOpen,
  HelpCircle,
  Home,
  Images,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  UserRound,
  X,
} from "lucide-react";

type HelpSection = {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tone: "client" | "artisan" | "neutral";
  icon: typeof Home;
  steps: { heading: string; detail: string }[];
};

const HELP_SECTIONS: HelpSection[] = [
  {
    id: "spaces",
    title: "Comprendre les espaces Client (Bleu) & Jobeur (Jaune)",
    subtitle: "Un seul compte pour demander un service ou proposer vos compétences",
    badge: "Démarrage",
    tone: "client",
    icon: ArrowLeftRight,
    steps: [
      {
        heading: "Espace Client (Bleu)",
        detail:
          "Permet de rechercher des jobeurs autour de vous, consulter leurs profils, publier des demandes (standard ou urgentes), comparer les propositions, valider la fin des travaux et laisser une note.",
      },
      {
        heading: "Espace Jobeur (Jaune)",
        detail:
          "Permet de trouver les demandes clients à proximité, envoyer vos tarifs et délais, gérer votre profil professionnel (activité, disponibilités, portfolio) et déclarer vos prestations terminées.",
      },
      {
        heading: "Basculer entre les deux",
        detail:
          "Sur mobile, utilisez les boutons Client / Jobeur centrés tout en haut. Sur ordinateur, cliquez sur le bouton de bascule en haut du menu latéral gauche.",
      },
    ],
  },
  {
    id: "location",
    title: "Géolocalisation libre & barre de distance",
    subtitle: "Choisissez n'importe quelle ville dans le monde et réglez le rayon de recherche",
    badge: "Proximité",
    tone: "client",
    icon: Compass,
    steps: [
      {
        heading: "Choisir librement sa ville ou son GPS",
        detail:
          "Cliquez sur « Ma position » pour détecter automatiquement votre emplacement via GPS, ou sur « Choisir ma ville » pour saisir manuellement n'importe quelle ville ou commune dans le monde (ex. Cotonou, Abidjan, Lomé, Dakar, Paris…).",
      },
      {
        heading: "Régler le rayon librement",
        detail:
          "Faites glisser la barre « Rayon de proximité » (de 1 km à 150 km) pour élargir ou affiner la recherche des jobeurs (côté Client) et des demandes (côté Jobeur).",
      },
      {
        heading: "Localisation du téléphone",
        detail:
          "ProxyJob utilise directement la localisation GPS ou réseau de votre téléphone pour afficher les jobeurs et demandes près de vous. Vous pouvez aussi changer de ville à tout moment.",
      },
    ],
  },
  {
    id: "currency",
    title: "Devise d'affichage (Franc CFA, Euro, Dollar)",
    subtitle: "Afficher vos budgets et propositions en FCFA, € ou $ selon votre préférence",
    badge: "Paramètres",
    tone: "artisan",
    icon: Coins,
    steps: [
      {
        heading: "Devise par défaut : Franc CFA (FCFA)",
        detail:
          "Par défaut, tous les budgets des demandes, tarifs proposés par les jobeurs et montants de prestations sont affichés en Franc CFA (FCFA).",
      },
      {
        heading: "Changer entre CFA, Euro et Dollar",
        detail:
          "Ouvrez Mon compte > Paramètres > Devise, puis sélectionnez librement « Franc CFA (FCFA) », « Euro (€) » ou « Dollar ($) ». Le changement s'applique immédiatement à toute l'interface et reste enregistré sur votre compte.",
      },
    ],
  },
  {
    id: "portfolio",
    title: "Portfolio Avant / Après & Dossiers Galerie",
    subtitle: "Mettre en valeur ses réalisations et les explorer en grand format",
    badge: "Jobeur & Client",
    tone: "artisan",
    icon: Images,
    steps: [
      {
        heading: "Mode 1 — Avant / Après par slide barre",
        detail:
          "Sur le profil d'un jobeur, cliquez sur « Voir Portfolio » puis choisissez l'onglet « Avant / Après ». Glissez la barre verticale centrale pour comparer facilement la photo initiale et le résultat final, quel que soit le format d'image.",
      },
      {
        heading: "Mode 2 — Dossier Galerie (max 10 photos)",
        detail:
          "Cliquez sur un dossier de la galerie pour parcourir ses photos à l'horizontale en aperçu complet. Touchez une photo pour l'ouvrir en grand format et utilisez les boutons + / - ou le double-tap pour zoomer et dézoomer.",
      },
      {
        heading: "Ajouter vos réalisations (côté Jobeur)",
        detail:
          "Dans Espace Jobeur > Profil pro > Portfolio & Galerie, choisissez l'onglet « Avant / Après » ou « Dossier (max 10) » pour importer vos images.",
      },
    ],
  },
  {
    id: "lifecycle",
    title: "Messagerie & cycle de validation en 3 étapes",
    subtitle: "Suivre chaque prestation en toute transparence dans vos discussions",
    badge: "Messagerie",
    tone: "client",
    icon: MessageCircle,
    steps: [
      {
        heading: "Accéder aux discussions et au profil",
        detail:
          "Ouvrez Messages depuis la barre de navigation en bas (sur mobile) ou le menu latéral (sur ordinateur). En haut d'une conversation, cliquez sur le nom de votre interlocuteur pour ouvrir directement son profil.",
      },
      {
        heading: "Étape 1 — Déclarée (Jobeur uniquement)",
        detail:
          "Une fois le travail accompli, le Jobeur appuie sur « Déclarer la prestation terminée ». Lui seul peut déclencher cette étape.",
      },
      {
        heading: "Étape 2 — Validée ou Signalée (Client uniquement)",
        detail:
          "Le Client reçoit la demande de validation dans la discussion : il confirme que la prestation est terminée (ce qui incrémente le compteur officiel du jobeur) ou signale un problème si le travail doit être corrigé.",
      },
      {
        heading: "Étape 3 — Évaluée (Client uniquement)",
        detail:
          "Après validation, le Client attribue une note de 1 à 5 étoiles et rédige un avis public sur la qualité de l'intervention.",
      },
    ],
  },
  {
    id: "account",
    title: "Mon compte, Paramètres, Notifications & Sécurité",
    subtitle: "Gérer vos informations personnelles, alertes et déconnexion",
    badge: "Compte",
    tone: "neutral",
    icon: Settings,
    steps: [
      {
        heading: "Paramètres du compte, SMS OTP et devise",
        detail:
          "Dans Mon compte > Paramètres, modifiez votre photo (« Choisir une photo »), votre nom, votre ville, votre devise (Franc CFA, Euro ou Dollar), vérifiez votre numéro par code SMS (« Vérifier par SMS (OTP) »), modifiez votre adresse email ou demandez un lien « Mot de passe oublié ».",
      },
      {
        heading: "Notifications en temps réel",
        detail:
          "La cloche en haut à droite indique vos nouvelles activités (propositions reçues, validations, avis). Ouvrir ou cliquer sur une notification la marque automatiquement comme lue.",
      },
      {
        heading: "Mise en garde & déconnexion sécurisée",
        detail:
          "Tout en bas de Mon compte, consultez à tout moment la Mise en garde ProxyJob et utilisez « Se déconnecter » avec confirmation avant fermeture de session.",
      },
    ],
  },
];

export default function AidePage() {
  return (
    <SessionProvider>
      <AideContent />
    </SessionProvider>
  );
}

function AideContent() {
  const { me } = useSession();
  const [queryText, setQueryText] = useState("");
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    spaces: true,
    lifecycle: true,
  });

  const fallbackHref = me && !me.emailVerificationRequired ? "/profil" : "/bienvenue";

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return HELP_SECTIONS;
    return HELP_SECTIONS.filter(
      (sec) =>
        sec.title.toLowerCase().includes(q) ||
        sec.subtitle.toLowerCase().includes(q) ||
        sec.steps.some(
          (st) =>
            st.heading.toLowerCase().includes(q) || st.detail.toLowerCase().includes(q)
        )
    );
  }, [queryText]);

  function toggleSection(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BackButton fallbackHref={fallbackHref} />
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/images/proxyjob-icon.webp"
                alt=""
                width={28}
                height={28}
                className="h-7 w-7 shrink-0 object-contain"
              />
              <h1 className="font-display truncate text-lg font-bold tracking-tight text-slate-900">
                Aide &amp; guide ProxyJob
              </h1>
            </div>
          </div>
          <Link
            href="/securite"
            className="pj-interactive inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Sécurité</span>
          </Link>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-4xl space-y-5 px-4 py-6 pb-16 sm:px-6">
        {/* Hero Aide */}
        <section className="rounded-3xl bg-gradient-to-br from-client-600 via-client-700 to-client-800 p-6 text-white shadow-[var(--shadow-float-client)]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                <HelpCircle size={13} aria-hidden="true" /> Centre d&apos;aide
              </span>
              <h2 className="font-display text-xl font-bold sm:text-2xl">
                Comment utiliser ProxyJob ?
              </h2>
              <p className="max-w-xl text-sm text-client-100">
                Retrouvez ici chaque étape pour publier une demande, trouver un jobeur, gérer votre portfolio et valider vos prestations en toute sérénité.
              </p>
            </div>
          </div>

          {/* Barre de recherche aide */}
          <div className="relative mt-4">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              type="text"
              aria-label="Rechercher dans l'aide"
              placeholder="Rechercher un sujet (devise, FCFA, ville, portfolio, validation…)"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              className="min-h-11 w-full rounded-2xl border border-white/20 bg-white py-2.5 pl-10 pr-12 text-base text-slate-900 shadow-sm outline-none placeholder:text-slate-500 focus:ring-4 focus:ring-artisan-300/60 sm:text-sm"
            />
            {queryText && (
              <button
                type="button"
                aria-label="Effacer la recherche"
                onClick={() => setQueryText("")}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </section>

        {/* Repères rapides des icônes de l'interface */}
        <section className="soft-card p-5">
          <h2 className="mb-3 font-display text-sm font-bold text-slate-900">
            Repères rapides dans l&apos;interface
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { icon: Home, label: "Accueil", desc: "Vue générale et stats", cls: "bg-client-50 text-client-600" },
              { icon: Search, label: "Recherche / Missions", desc: "Rayon & ville GPS", cls: "bg-artisan-100 text-amber-800" },
              { icon: MessageCircle, label: "Messages", desc: "Échanges & validation", cls: "bg-client-50 text-client-600" },
              { icon: UserRound, label: "Mon compte", desc: "Paramètres & Aide", cls: "bg-slate-100 text-slate-700" },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3">
                <span className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${item.cls}`}>
                  <item.icon size={16} aria-hidden="true" />
                </span>
                <p className="mt-2 text-xs font-semibold text-slate-900">{item.label}</p>
                <p className="text-[11px] text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Guides détaillés accordéon */}
        {filtered.length === 0 ? (
          <div className="soft-card p-8 text-center">
            <HelpCircle size={28} className="mx-auto text-slate-400" aria-hidden="true" />
            <p className="mt-2 font-semibold text-slate-700">Aucun sujet trouvé pour « {queryText} »</p>
            <button
              type="button"
              onClick={() => setQueryText("")}
              className="pj-btn mt-3 min-h-11 rounded-xl bg-client-50 px-4 py-2 text-xs font-semibold text-client-700 hover:bg-client-100"
            >
              Afficher tous les guides
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((sec) => {
              const Icon = sec.icon;
              const isOpen = queryText.trim().length > 0 || Boolean(openIds[sec.id]);
              const panelId = `help-panel-${sec.id}`;
              const iconCls =
                sec.tone === "artisan"
                  ? "bg-artisan-100 text-amber-900"
                  : sec.tone === "client"
                    ? "bg-client-50 text-client-600"
                    : "bg-slate-100 text-slate-700";

              return (
                <section key={sec.id} className="soft-card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleSection(sec.id)}
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50/80"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${iconCls}`}>
                        <Icon size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-bold text-slate-900 sm:text-base">
                            {sec.title}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {sec.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">{sec.subtitle}</p>
                      </div>
                    </div>
                    <ChevronDown
                      size={18}
                      aria-hidden="true"
                      className={`shrink-0 text-slate-500 transition-transform duration-200 ${isOpen ? "rotate-180 text-client-600" : ""}`}
                    />
                  </button>

                  {isOpen && (
                    <div id={panelId} className="animate-pj-slide space-y-2.5 border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5">
                      {sec.steps.map((step) => (
                        <div
                          key={step.heading}
                          className="flex items-start gap-2.5 rounded-2xl border border-slate-200/70 bg-white p-3.5"
                        >
                          <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-emerald-600" />
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-slate-900 sm:text-sm">{step.heading}</p>
                            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">{step.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {/* Légende cycle rapide */}
        <section className="rounded-3xl border border-artisan-300/80 bg-artisan-50/90 p-5">
          <div className="flex flex-wrap items-center gap-2 text-amber-950">
            <Briefcase size={17} aria-hidden="true" />
            <h2 className="font-display text-sm font-bold">Rappel des rôles de validation</h2>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-white/90 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-amber-900">
                <SlidersHorizontal size={13} /> 1. Déclarée (Jobeur)
              </p>
              <p className="mt-1 text-slate-600">Seul le jobeur déclare que le travail est terminé.</p>
            </div>
            <div className="rounded-2xl bg-white/90 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-client-700">
                <Bell size={13} /> 2. Validée (Client)
              </p>
              <p className="mt-1 text-slate-600">Le client vérifie et confirme ou signale un souci.</p>
            </div>
            <div className="rounded-2xl bg-white/90 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
                <Star size={13} /> 3. Évaluée (Client)
              </p>
              <p className="mt-1 text-slate-600">Le client note le prestataire et publie son avis.</p>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap justify-center gap-3 pt-1">
          <Link
            href={fallbackHref}
            className="pj-btn min-h-11 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-client-700"
          >
            {me && !me.emailVerificationRequired ? "Retour à Mon compte" : "Retour à l'accueil"}
          </Link>
          <Link
            href="/securite"
            className="pj-interactive inline-flex min-h-11 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FolderOpen size={15} aria-hidden="true" /> Consignes de sécurité
          </Link>
        </div>
      </main>
    </div>
  );
}
