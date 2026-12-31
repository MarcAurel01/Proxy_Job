"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import AppShell, { useSession } from "@/components/AppShell";
import { PageHeroHeader } from "@/components/PageHeroHeader";
import { ProxyJobIdBadge } from "@/components/ProxyJobIdBadge";
import { api } from "@/lib/api-client";
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquareHeart,
  Send,
  Star,
} from "lucide-react";

type FeedbackKind = "avis" | "recommandation" | "bug";

const KIND_OPTIONS: ReadonlyArray<{
  value: FeedbackKind;
  label: string;
  desc: string;
  icon: typeof Star;
  activeCls: string;
  iconCls: string;
}> = [
  {
    value: "avis",
    label: "Donner un avis",
    desc: "Évaluer votre expérience globale sur ProxyJob",
    icon: Star,
    activeCls: "border-client-500 bg-client-50/75 ring-1 ring-client-200",
    iconCls: "bg-client-600 text-white",
  },
  {
    value: "recommandation",
    label: "Recommandation",
    desc: "Proposer une amélioration ou nouvelle idée",
    icon: Lightbulb,
    activeCls: "border-artisan-500 bg-artisan-50 ring-1 ring-artisan-300",
    iconCls: "bg-artisan-500 text-slate-950",
  },
  {
    value: "bug",
    label: "Signaler un bug",
    desc: "Décrire un problème technique rencontré",
    icon: Bug,
    activeCls: "border-rose-400 bg-rose-50/80 ring-1 ring-rose-200",
    iconCls: "bg-rose-600 text-white",
  },
];

const PAGE_CHOICES = [
  "Accueil Client / Jobeur",
  "Recherche de jobeur",
  "Missions & candidatures",
  "Messagerie & discussions",
  "Notifications",
  "Mon compte / Profil public",
  "Paramètres",
  "Connexion / Inscription",
  "Autre page",
] as const;

function detectDeviceSummary(): string {
  if (typeof window === "undefined") return "Inconnu";
  const w = window.innerWidth;
  const kind = w < 640 ? "Mobile" : w < 1024 ? "Tablette" : "Ordinateur";
  return `${kind} (${w}×${window.innerHeight})`;
}

export default function AvisRecommandationsPage() {
  return (
    <AppShell space="client" allowAnySpace hideHeader title="Avis et recommandations">
      <AvisRecommandationsView />
    </AppShell>
  );
}

function AvisRecommandationsView() {
  const { me } = useSession();
  const [kind, setKind] = useState<FeedbackKind>("avis");
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState<string>(PAGE_CHOICES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sentId, setSentId] = useState<string | null>(null);

  if (!me || me.emailVerificationRequired) return null;

  const activeRating = hoverRating || rating;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError("");

    const cleanTitle = title.trim();
    const cleanMessage = message.trim();

    if (kind === "avis" && (rating < 1 || rating > 5)) {
      setError("Veuillez choisir une note entre 1 et 5 étoiles.");
      return;
    }
    if (cleanTitle.length < 3) {
      setError("Veuillez saisir un titre court (3 caractères minimum).");
      return;
    }
    if (cleanMessage.length < 10) {
      setError("Veuillez détailler votre message (10 caractères minimum).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api<{ ok: boolean; id: string }>("/api/feedback", {
        method: "POST",
        body: JSON.stringify({
          kind,
          rating: kind === "avis" ? rating : null,
          title: cleanTitle,
          message: cleanMessage,
          page: kind === "bug" ? page : null,
          deviceInfo: detectDeviceSummary(),
        }),
      });
      setSentId(res.id || "ok");
      setTitle("");
      setMessage("");
      setRating(5);
    } catch (err) {
      setError((err as Error).message || "Impossible d'envoyer votre retour. Réessayez.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-8">
      <PageHeroHeader
        title="Avis et recommandations"
        subtitle="Aidez-nous à améliorer ProxyJob : votre retour arrive directement chez l'équipe Admin"
        icon={MessageSquareHeart}
        tone="settings"
        backHref="/parametres"
        backLabel="Paramètres"
      />

      {sentId ? (
        <section className="soft-card space-y-4 p-6 text-center sm:p-8">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
            <CheckCircle2 size={28} aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Merci pour votre contribution !
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Votre {kind === "bug" ? "signalement de bug" : kind === "recommandation" ? "recommandation" : "avis"}{" "}
              a bien été transmis à l&apos;administration ProxyJob pour analyse.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setSentId(null);
                setError("");
              }}
              className="pj-btn min-h-11 rounded-2xl bg-client-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-client-700"
            >
              Envoyer un autre retour
            </button>
            <Link
              href="/parametres"
              className="pj-interactive inline-flex min-h-11 items-center rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Retour aux paramètres
            </Link>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="soft-card space-y-5 p-5 sm:p-6">
          {me.user.proxyjob_id && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
              <span className="text-xs font-medium text-slate-600">
                Envoyé sous votre compte <strong className="text-slate-900">{me.user.name}</strong>
              </span>
              <ProxyJobIdBadge proxyjobId={me.user.proxyjob_id} />
            </div>
          )}

          {/* Type de retour */}
          <div>
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quel est l&apos;objet de votre message ?
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {KIND_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = kind === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setKind(opt.value);
                      setError("");
                    }}
                    className={`flex flex-col items-start gap-2 rounded-2xl border-2 p-3.5 text-left transition-colors duration-200 ${
                      active
                        ? opt.activeCls
                        : "border-slate-100 bg-slate-50/60 hover:border-slate-200 hover:bg-white"
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                        active ? opt.iconCls : "bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Note par étoiles (pour les avis) */}
          {kind === "avis" && (
            <div>
              <span className="mb-2 block text-sm font-semibold text-slate-800">
                Votre note sur ProxyJob
              </span>
              <div className="flex items-center gap-1.5" role="group" aria-label="Note sur 5 étoiles">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} étoile${value > 1 ? "s" : ""}`}
                    aria-pressed={rating === value}
                    onMouseEnter={() => setHoverRating(value)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(value)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 transition-colors hover:bg-artisan-50"
                  >
                    <Star
                      size={22}
                      aria-hidden="true"
                      className={
                        value <= activeRating
                          ? "fill-artisan-500 text-artisan-500"
                          : "text-slate-300"
                      }
                    />
                  </button>
                ))}
                <span className="ml-2 text-sm font-bold text-slate-900 tabular-nums">
                  {rating}/5
                </span>
              </div>
            </div>
          )}

          {/* Page concernée (pour les bugs) */}
          {kind === "bug" && (
            <div>
              <label
                htmlFor="feedback-page"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Page où le problème est survenu
              </label>
              <select
                id="feedback-page"
                value={page}
                onChange={(e) => setPage(e.target.value)}
                className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100"
              >
                {PAGE_CHOICES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Titre */}
          <div>
            <label
              htmlFor="feedback-title"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              {kind === "bug"
                ? "Résumé du bug"
                : kind === "recommandation"
                  ? "Titre de votre idée"
                  : "Titre de votre avis"}
            </label>
            <input
              id="feedback-title"
              type="text"
              maxLength={120}
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError("");
              }}
              placeholder={
                kind === "bug"
                  ? "Ex. Le bouton envoyer ne répond plus dans la messagerie"
                  : kind === "recommandation"
                    ? "Ex. Ajouter un filtre par disponibilité le week-end"
                    : "Ex. Application rapide et facile à utiliser"
              }
              className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100"
            />
          </div>

          {/* Message détaillé */}
          <div>
            <label
              htmlFor="feedback-message"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Détails
            </label>
            <textarea
              id="feedback-message"
              rows={5}
              maxLength={2000}
              required
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError("");
              }}
              placeholder={
                kind === "bug"
                  ? "Expliquez ce que vous faisiez, ce qui s'est passé et ce que vous attendiez..."
                  : kind === "recommandation"
                    ? "Décrivez comment cette amélioration vous aiderait au quotidien..."
                    : "Partagez ce que vous aimez et ce que nous pouvons encore améliorer..."
              }
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900 outline-none focus:border-client-500 focus:bg-white focus:ring-2 focus:ring-client-100"
            />
            <p className="mt-1 text-right text-[11px] font-medium text-slate-400 tabular-nums">
              {message.length}/2000
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="pj-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3 text-sm font-semibold text-white hover:bg-client-700 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 size={17} className="animate-spin" aria-hidden="true" />
            ) : (
              <Send size={17} aria-hidden="true" />
            )}
            <span>
              {submitting
                ? "Envoi en cours…"
                : kind === "bug"
                  ? "Envoyer le signalement de bug"
                  : kind === "recommandation"
                    ? "Envoyer ma recommandation"
                    : "Envoyer mon avis"}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}
