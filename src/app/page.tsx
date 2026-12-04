"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { api, getCachedMe } from "@/lib/api-client";
import type { MeResponse } from "@/lib/types";

export default function SplashPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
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
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-6">
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-3 shadow-md">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={64} height={64} className="h-14 w-14 animate-pulse object-contain" />
          </div>
          <p className="text-sm font-bold tracking-wide text-slate-400">ProxyJob</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#F8FAFC]">
      <div className="pointer-events-none absolute -right-28 -top-28 h-80 w-80 rounded-full bg-artisan-200/45 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -left-28 h-96 w-96 rounded-full bg-client-200/45 blur-3xl" />

      <div className="relative flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-6 flex h-32 w-32 items-center justify-center rounded-[2rem] border border-slate-200/80 bg-white p-4 shadow-xl ring-4 ring-white/80">
          <img
            src="/images/proxyjob-square.webp"
            alt="ProxyJob"
            width={112}
            height={112}
            className="h-full w-full object-contain"
          />
        </div>

        <h1 aria-label="ProxyJob" className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
          Proxy<span className="text-client-600">Job</span>
        </h1>
        <p className="mt-3 max-w-sm text-base font-medium leading-relaxed text-slate-500">
          Des services locaux de confiance, près de chez vous — côté Client comme côté Jobeur.
        </p>

        <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
          <Link
            href="/bienvenue"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 text-base font-bold text-white shadow-md transition-transform duration-150 hover:brightness-110 active:scale-[0.98]"
          >
            Commencer <ArrowRight size={18} />
          </Link>
          <Link
            href="/securite"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/90 bg-white px-6 py-3.5 text-sm font-bold text-slate-700 shadow-xs transition-transform duration-150 hover:bg-slate-50 active:scale-[0.98]"
          >
            <ShieldCheck size={18} className="text-emerald-600" />
            Consignes de sécurité
          </Link>
        </div>
      </div>

      <p className="relative pb-8 text-center text-xs font-medium text-slate-400">
        Jobeurs locaux · Particuliers · Entreprises de proximité
      </p>
    </div>
  );
}
