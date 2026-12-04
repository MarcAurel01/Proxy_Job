"use client";

import Link from "next/link";
import Image from "next/image";
import { MapPin, ShieldCheck, Sparkles, Handshake, Eye, Zap } from "lucide-react";

const VALUES = [
  { icon: ShieldCheck, title: "Fiabilité", text: "Des prestataires de confiance et des transactions sécurisées.", color: "text-client-600 bg-client-50" },
  { icon: Sparkles, title: "Personnalisation", text: "Une expérience adaptée à vos besoins spécifiques.", color: "text-artisan-600 bg-artisan-100" },
  { icon: Eye, title: "Transparence", text: "Des informations claires et vérifiables sur les prestataires.", color: "text-client-600 bg-client-50" },
  { icon: Zap, title: "Efficacité", text: "Des mises en relation rapides entre clients et artisans.", color: "text-artisan-600 bg-artisan-100" },
];

const MODES = [
  { title: "Mode Client", desc: "Vous cherchez un artisan près de chez vous : plomberie, électricité, couture…", color: "border-client-200 bg-client-50" },
  { title: "Mode Artisan", desc: "Vous proposez vos services et cherchez des clients à proximité.", color: "border-artisan-300 bg-artisan-50" },
  { title: "Les deux", desc: "Un seul compte pour basculer d'un espace à l'autre en un clic.", color: "border-gray-200 bg-white" },
];

export default function BienvenuePage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-100">
        <div className="mx-auto flex max-w-md items-center justify-between px-5 py-4">
          <Link href="/" className="flex min-h-11 items-center gap-2">
            <Image src="/images/proxijob-icon-2.png" alt="ProxiJob" width={36} height={36} className="rounded-lg" />
            <span aria-label="ProxiJob" className="text-xl font-extrabold text-gray-900">
              Proxi<span className="text-client-600">Job</span>
            </span>
          </Link>
          <Link href="/auth?mode=login" className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-client-600">
            Connexion
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-md px-5 pb-16">
        <section className="py-10 text-center">
          <h1 className="text-3xl font-extrabold leading-tight text-gray-900">
            Bienvenue sur <span className="text-client-600">ProxiJob</span>
          </h1>
          <p className="mx-auto mt-4 max-w-sm text-[15px] leading-relaxed text-gray-500">
            Notre mission : <strong className="text-gray-700">faciliter la mise en relation</strong>{" "}
            entre prestataires de services et clients locaux, pour développer l&apos;économie de proximité.
          </p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-600">
            <Handshake size={16} className="text-client-600" />
            Un écosystème local, humain et sécurisé
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-bold text-gray-900">Nos valeurs</h2>
          <div className="grid grid-cols-2 gap-3">
            {VALUES.map((v) => (
              <div key={v.title} className="rounded-2xl border border-gray-100 p-4">
                <div className={`mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl ${v.color}`}>
                  <v.icon size={20} />
                </div>
                <p className="font-bold text-gray-900">{v.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-500">{v.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Un compte, trois façons de l&apos;utiliser</h2>
          <div className="flex flex-col gap-3">
            {MODES.map((m) => (
              <div key={m.title} className={`rounded-2xl border p-4 ${m.color}`}>
                <p className="font-bold text-gray-900">{m.title}</p>
                <p className="mt-1 text-sm text-gray-600">{m.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-green-200 bg-green-50 p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck size={22} className="mt-0.5 shrink-0 text-green-600" />
            <div>
              <p className="font-bold text-green-800">Sécurité avant tout</p>
              <p className="mt-1 text-sm leading-relaxed text-green-700">
                Consultez les profils, gardez vos échanges sur la plateforme et laissez un avis après chaque
                prestation.
              </p>
              <Link href="/securite" className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-green-700 underline">
                Lire la mise en garde complète →
              </Link>
            </div>
          </div>
        </section>

        <div className="mt-10 flex flex-col gap-3">
          <Link
            href="/auth?mode=signup"
            className="flex w-full items-center justify-center rounded-2xl bg-client-600 px-6 py-4 text-base font-bold text-white shadow-md transition active:scale-95"
          >
            Créer mon compte
          </Link>
          <Link
            href="/auth?mode=login"
            className="flex w-full items-center justify-center rounded-2xl border border-gray-200 bg-white px-6 py-4 text-base font-semibold text-gray-700 transition active:scale-95"
          >
            J&apos;ai déjà un compte
          </Link>
        </div>
      </main>
    </div>
  );
}
