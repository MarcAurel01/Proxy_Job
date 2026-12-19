import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Eye,
  Handshake,
  Home,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";

const VALUES = [
  {
    icon: ShieldCheck,
    title: "Fiabilité",
    text: "Des profils vérifiés, des avis authentiques et des échanges encadrés.",
    color: "bg-client-50 text-client-600 ring-1 ring-client-100",
  },
  {
    icon: Sparkles,
    title: "Simplicité",
    text: "Publiez un besoin ou proposez vos services en quelques gestes clairs.",
    color: "bg-artisan-100 text-amber-800 ring-1 ring-artisan-200",
  },
  {
    icon: Eye,
    title: "Transparence",
    text: "Des informations lisibles sur chaque jobeur, ses réalisations et tarifs.",
    color: "bg-client-50 text-client-600 ring-1 ring-client-100",
  },
  {
    icon: Zap,
    title: "Réactivité",
    text: "Des mises en relation géolocalisées avec vos prestataires de quartier.",
    color: "bg-artisan-100 text-amber-800 ring-1 ring-artisan-200",
  },
];

const MODES = [
  {
    icon: Home,
    badge: "Espace Client · Bleu",
    title: "Mode Client",
    desc: "Vous cherchez un jobeur près de chez vous : plomberie, électricité, jardinage, couture…",
    cardCls: "border-client-200/80 bg-gradient-to-br from-client-50/90 to-white",
    iconCls: "bg-client-600 text-white",
    badgeCls: "bg-client-100 text-client-700",
  },
  {
    icon: Briefcase,
    badge: "Espace Jobeur · Jaune",
    title: "Mode Jobeur",
    desc: "Vous proposez vos compétences, gérez votre portfolio et répondez aux demandes proches.",
    cardCls: "border-artisan-300/80 bg-gradient-to-br from-artisan-50 to-white",
    iconCls: "bg-artisan-500 text-slate-950",
    badgeCls: "bg-artisan-100 text-amber-900",
  },
  {
    icon: Users,
    badge: "Compte unifié",
    title: "Les deux espaces",
    desc: "Un seul compte pour basculer instantanément entre Client et Jobeur sans vous reconnecter.",
    cardCls: "border-slate-200/80 bg-white",
    iconCls: "bg-slate-900 text-white",
    badgeCls: "bg-slate-100 text-slate-700",
  },
];

export default function BienvenuePage() {
  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)]">
      <header className="sticky top-0 z-40 border-b border-slate-200/75 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link href="/" className="group flex min-h-11 items-center gap-2.5" aria-label="ProxyJob — Accueil">
            <img
              src="/images/proxyjob-full.webp"
              alt=""
              width={144}
              height={48}
              className="h-8 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.03] sm:h-9"
            />
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/auth?mode=login"
              className="inline-flex min-h-11 items-center rounded-2xl px-3 text-xs font-semibold text-client-600 transition-[transform,background-color] duration-200 ease-in-out hover:-translate-y-0.5 hover:bg-client-50 active:scale-95 sm:px-4 sm:text-sm"
            >
              Connexion
            </Link>
            <Link
              href="/auth?mode=signup"
              className="pj-btn group inline-flex min-h-11 items-center rounded-2xl bg-client-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-client-700 sm:px-5 sm:text-sm"
            >
              <span>Créer un compte</span>
              <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="animate-pj-fade mx-auto max-w-6xl space-y-12 px-4 py-8 pb-20 sm:px-6 sm:py-12">
        {/* Hero Clean & Soft UI */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="text-center lg:col-span-7 lg:text-left">
            <div className="pj-interactive inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white px-4 py-2 text-xs font-semibold text-slate-600 sm:text-sm">
              <Handshake size={16} aria-hidden="true" className="text-client-600" />
              Un écosystème local, humain et sécurisé
            </div>
            <h1 className="font-display mt-5 text-2xl font-bold leading-tight tracking-tight text-slate-900 sm:text-3xl lg:text-[2.5rem]">
              Bienvenue sur{" "}
              <span className="text-client-600">Proxy</span>
              <span className="text-artisan-600">Job</span>
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600 lg:mx-0">
              Notre mission : <strong className="font-semibold text-slate-900">faciliter la mise en relation</strong>{" "}
              entre prestataires de services et clients locaux, pour développer l&apos;économie de proximité.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link
                href="/auth?mode=signup"
                className="pj-btn group min-h-12 rounded-2xl bg-client-600 px-7 py-3.5 text-base font-semibold text-white hover:bg-client-700"
              >
                <span>Créer mon compte</span>
                <ArrowRight size={18} aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
              <Link
                href="/auth?mode=login"
                className="pj-btn min-h-12 rounded-2xl border border-slate-200/90 bg-white px-7 py-3.5 text-base font-semibold text-slate-700 hover:border-client-200 hover:bg-slate-50"
              >
                J&apos;ai déjà un compte
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="soft-card-hover relative overflow-hidden p-5 sm:p-8">
              <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-artisan-200/45 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-10 -left-10 h-36 w-36 rounded-full bg-client-200/45 blur-2xl" />
              <div className="relative flex flex-col items-center text-center">
                <div className="flex h-28 w-28 items-center justify-center rounded-3xl border border-slate-100 bg-slate-50/80 p-3 shadow-sm transition-transform duration-200 hover:scale-[1.03]">
                  <img
                    src="/images/proxyjob-square.webp"
                    alt="Emblème ProxyJob"
                    width={96}
                    height={96}
                    className="h-full w-full object-contain"
                  />
                </div>
                <p className="font-display mt-4 text-base font-bold text-slate-900">
                  Une seule plateforme, deux univers
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Des repères visuels clairs à chaque instant pour client et jobeur.
                </p>
                <div className="mt-5 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
                  <div className="pj-interactive rounded-2xl border border-client-200/70 bg-client-50/75 p-3.5">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-client-600 text-white shadow-xs">
                      <Home size={16} aria-hidden="true" />
                    </span>
                    <p className="mt-2 text-sm font-semibold text-slate-900">Client</p>
                    <p className="text-xs text-slate-600">Trouver &amp; commander</p>
                  </div>
                  <div className="pj-interactive rounded-2xl border border-artisan-300/70 bg-artisan-50 p-3.5">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-artisan-500 text-slate-950 shadow-xs">
                      <Briefcase size={16} aria-hidden="true" />
                    </span>
                    <p className="mt-2 text-sm font-semibold text-slate-900">Jobeur</p>
                    <p className="text-xs text-slate-600">Postuler &amp; intervenir</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Valeurs */}
        <section>
          <h2 className="font-display mb-4 text-xl font-bold tracking-tight text-slate-900">Nos valeurs</h2>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map((v) => (
              <div key={v.title} className="soft-card-hover group p-5">
                <div className={`mb-3.5 inline-flex h-11 w-11 items-center justify-center rounded-2xl transition-transform duration-200 group-hover:scale-105 ${v.color}`}>
                  <v.icon size={21} aria-hidden="true" />
                </div>
                <p className="font-display text-base font-bold text-slate-900">{v.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{v.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3 Modes */}
        <section>
          <h2 className="font-display mb-4 text-xl font-bold tracking-tight text-slate-900">
            Un compte, trois façons de l&apos;utiliser
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {MODES.map((m) => (
              <div key={m.title} className={`pj-interactive group rounded-3xl border p-5 ${m.cardCls}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl shadow-xs transition-transform duration-200 group-hover:scale-105 ${m.iconCls}`}>
                    <m.icon size={20} aria-hidden="true" />
                  </span>
                  <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${m.badgeCls}`}>{m.badge}</span>
                </div>
                <p className="font-display mt-4 text-base font-bold text-slate-900">{m.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{m.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Sécurité */}
        <section className="soft-card-hover border-emerald-200/80 bg-emerald-50/85 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
              <div>
                <p className="font-display text-base font-bold text-emerald-950">Sécurité avant tout</p>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-emerald-800">
                  Consultez les profils, gardez vos échanges sur la messagerie intégrée et laissez un avis après chaque
                  prestation.
                </p>
              </div>
            </div>
            <Link
              href="/securite"
              className="pj-btn group min-h-11 shrink-0 rounded-2xl bg-white px-5 py-2.5 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100/40"
            >
              <span>Lire la mise en garde complète</span>
              <ArrowRight size={16} aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
