"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { MapPin, ShieldCheck } from "lucide-react";
import { api, getCachedMe } from "@/lib/api-client";
import type { MeResponse } from "@/lib/types";

export default function SplashPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    // Session déjà active : on entre directement dans le premier espace activé.
    const cached = getCachedMe();
    if (cached) {
      router.replace(cached.spaces.includes("client") ? "/client" : "/artisan");
      return;
    }
    api<MeResponse>("/api/auth/me")
      .then((me) => {
        const home = me.spaces.includes("client") ? "/client" : "/artisan";
        router.replace(home);
      })
      .catch(() => setChecked(true));
  }, [router]);

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <div className="flex flex-col items-center gap-3">
          <Image src="/images/proxijob-logo-2.png" alt="ProxiJob" width={56} height={56} className="animate-bounce rounded-2xl" />
          <p className="text-sm font-semibold text-gray-400">ProxiJob</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-white">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-artisan-100" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 h-80 w-80 rounded-full bg-client-100" />

      <div className="relative flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="mb-6 rounded-3xl bg-white p-2 shadow-lg ring-4 ring-artisan-100">
          <Image
            src="/images/proxijob-logo-2.png"
            alt="ProxiJob"
            width={120}
            height={120}
            priority
            className="rounded-2xl"
          />
        </div>
        <h1 aria-label="ProxiJob" className="text-4xl font-extrabold tracking-tight text-gray-900">
          Proxi<span className="text-client-600">Job</span>
        </h1>
        <p className="mt-3 max-w-xs text-base font-medium text-gray-500">
          Des services locaux de confiance, près de chez vous.
        </p>

        <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
          <Link
            href="/bienvenue"
            className="flex w-full items-center justify-center rounded-2xl bg-client-600 px-6 py-4 text-base font-bold text-white shadow-md transition active:scale-95"
          >
            Commencer
          </Link>
          <Link
            href="/securite"
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-6 py-4 text-sm font-semibold text-gray-600 transition active:scale-95"
          >
            <ShieldCheck size={18} className="text-green-600" />
            Consignes de sécurité
          </Link>
        </div>
      </div>

      <p className="relative pb-8 text-center text-xs text-gray-400">
        Bricoleurs locaux · Propriétaires · Petites entreprises
      </p>
    </div>
  );
}
