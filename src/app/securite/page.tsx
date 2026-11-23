import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  ShieldCheck,
  MessageSquareText,
  Camera,
  HeartHandshake,
  MapPin,
  Scale,
  Lightbulb,
  CheckCircle2,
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
    <section className="rounded-2xl border border-gray-100 bg-white p-5">
      <div className="mb-3 flex items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${color}`}>
          <Icon size={20} />
        </span>
        <h2 className="text-base font-bold text-gray-900">{title}</h2>
      </div>
      <div className="space-y-2 text-sm leading-relaxed text-gray-600">{children}</div>
    </section>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-green-600" />
      <span>{children}</span>
    </li>
  );
}

export default function SecuritePage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-3 px-5 py-4">
          <Link href="/bienvenue" className="rounded-full p-1.5 text-gray-600 hover:bg-gray-100">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-lg font-bold text-gray-900">Mise en garde ProxiJob</h1>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-4 px-5 py-6 pb-16">
        {/* En-tête avec le logo ProxiJob (image seule, sans cadre) */}
        <div className="flex justify-center py-2">
          <Image
            src="/images/proxijob-guard.png"
            alt="Logo ProxiJob"
            width={140}
            height={140}
            priority
            className="h-auto w-auto object-contain"
          />
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white">
          <p className="text-lg font-bold">⚠️ Bienvenue sur ProxiJob</p>
          <p className="mt-2 text-sm leading-relaxed text-client-100">
            ProxiJob a été conçu pour faciliter la mise en relation entre les clients et les prestataires de
            services. Pour garantir une expérience <strong>sécurisée</strong>, <strong>transparente</strong> et{" "}
            <strong>bénéfique</strong> pour tous, lisez attentivement les recommandations suivantes.
          </p>
        </div>

        <Section icon={ShieldCheck} color="bg-client-50 text-client-600" title="Sécurité et confiance">
          <p className="font-semibold text-gray-800">Vérifiez toujours le profil du prestataire</p>
          <p className="text-gray-500">Avant de faire appel à un artisan ou à une entreprise :</p>
          <ul className="space-y-2">
            <Li>Lisez les avis laissés par les autres utilisateurs</Li>
            <Li>Vérifiez son expérience et son portfolio</Li>
            <Li>Consultez son historique de prestations</Li>
          </ul>
        </Section>

        <Section icon={Lightbulb} color="bg-artisan-100 text-artisan-600" title="Décrivez clairement votre besoin">
          <p className="text-gray-500">Pour obtenir les meilleurs résultats :</p>
          <ul className="space-y-2">
            <Li>Rédigez une description précise</Li>
            <Li>Ajoutez des photos lorsque cela est possible</Li>
            <Li>Précisez votre budget</Li>
            <Li>Mentionnez les contraintes importantes</Li>
          </ul>
          <p className="rounded-xl bg-artisan-50 px-3 py-2 text-artisan-700">
            Une demande détaillée augmente les chances de recevoir des propositions adaptées.
          </p>
        </Section>

        <Section icon={MessageSquareText} color="bg-client-50 text-client-600" title="Utilisez la messagerie ProxiJob">
          <p className="text-gray-500">
            Nous vous recommandons fortement de conserver vos échanges sur la plateforme. Cela permet :
          </p>
          <ul className="space-y-2">
            <Li>De garder une trace des discussions</Li>
            <Li>De faciliter le traitement des litiges</Li>
            <Li>D&apos;améliorer votre sécurité</Li>
          </ul>
        </Section>

        <Section icon={Camera} color="bg-artisan-100 text-artisan-600" title="Conservez des preuves">
          <p className="text-gray-500">Pour les travaux physiques, nous recommandons :</p>
          <ul className="space-y-2">
            <Li>De prendre des photos avant l&apos;intervention</Li>
            <Li>De prendre des photos après l&apos;intervention</Li>
            <Li>De conserver les devis et factures</Li>
          </ul>
          <p className="rounded-xl bg-artisan-50 px-3 py-2 text-artisan-700">
            Ces éléments peuvent être utiles en cas de désaccord.
          </p>
        </Section>

        <Section icon={HeartHandshake} color="bg-green-100 text-green-700" title="Respect et professionnalisme">
          <p className="text-gray-500">Tous les utilisateurs s&apos;engagent à :</p>
          <ul className="space-y-2">
            <Li>Respecter les autres membres</Li>
            <Li>Communiquer avec courtoisie</Li>
            <Li>Fournir des informations exactes</Li>
            <Li>Respecter leurs engagements</Li>
          </ul>
          <p className="rounded-xl bg-red-50 px-3 py-2 text-red-700">
            Les comportements abusifs peuvent entraîner la suspension ou la suppression définitive du compte.
          </p>
        </Section>

        <Section icon={MapPin} color="bg-client-50 text-client-600" title="Concernant les informations de localisation">
          <p>
            ProxiJob utilise votre position géographique afin d&apos;améliorer la pertinence des résultats. Votre
            localisation est utilisée uniquement dans le cadre du fonctionnement de la plateforme, conformément
            à notre politique de confidentialité.
          </p>
        </Section>

        <Section icon={Scale} color="bg-gray-100 text-gray-700" title="Limitation de responsabilité">
          <p>
            ProxiJob est une plateforme de mise en relation entre utilisateurs. Les artisans, entreprises et
            clients restent seuls responsables :
          </p>
          <ul className="space-y-2">
            <Li>Des informations qu&apos;ils publient</Li>
            <Li>Des accords qu&apos;ils concluent</Li>
            <Li>Des prestations réalisées</Li>
            <Li>Des paiements effectués hors de la plateforme</Li>
          </ul>
          <p className="rounded-xl bg-gray-100 px-3 py-2 text-gray-600">
            Les informations et vérifications de ProxiJob ne constituent pas une garantie absolue de compétence,
            de qualité ou d&apos;intégrité.
          </p>
        </Section>

        <div className="rounded-2xl bg-gradient-to-br from-artisan-300 to-artisan-500 p-5 text-gray-900">
          <p className="font-bold">💡 Conseil ProxiJob</p>
          <p className="mt-2 text-sm leading-relaxed">
            La meilleure expérience est obtenue lorsque la confiance, la transparence et la communication sont
            au rendez-vous. Prenez le temps de consulter les profils, comparez les propositions, échangez
            clairement et laissez un avis après chaque prestation afin d&apos;aider toute la communauté à grandir dans
            un environnement plus sûr et plus fiable.
          </p>
          <p className="mt-3 text-sm font-bold">Merci de faire partie de l&apos;aventure ProxiJob ❤️</p>
        </div>

      </main>
    </div>
  );
}
