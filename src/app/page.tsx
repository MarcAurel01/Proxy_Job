"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, RotateCcw, ShieldCheck } from "lucide-react";
import { api, getCachedMe } from "@/lib/api-client";
import type { MeResponse } from "@/lib/types";

export default function SplashPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [netError, setNetError] = useState("");
  const reqIdRef = useRef(0);
  const interactedRef = useRef(false);

  const resolveSession = useCallback(() => {
    const reqId = ++reqIdRef.current;
    setNetError("");
    const cached = getCachedMe();
    if (cached && !cached.emailVerificationRequired && cached.spaces && cached.spaces.length > 0) {
      if (!interactedRef.current) {
        router.replace(cached.spaces.includes("client") ? "/client" : "/artisan");
      }
      return;
    }
    api<MeResponse>("/api/auth/me")
      .then((me) => {
        if (reqId !== reqIdRef.current || interactedRef.current) return;
        if (me.emailVerificationRequired) {
          router.replace("/auth?verify=1");
          return;
        }
        if (!me.spaces || me.spaces.length === 0) {
          router.replace("/auth");
          return;
        }
        router.replace(me.spaces.includes("client") ? "/client" : "/artisan");
      })
      .catch((e: Error) => {
        if (reqId !== reqIdRef.current) return;
        if (e.message !== "Non connecté") {
          setNetError("Connexion momentanément indisponible. Réessayez ou continuez.");
        }
        setChecked(true);
      });
  }, [router]);

  useEffect(() => {
    resolveSession();
    return () => {
      reqIdRef.current += 1;
    };
  }, [resolveSession]);

  if (!checked) {
    return (
      <main id="main-content" className="flex min-h-dvh items-center justify-center bg-[var(--surface-canvas)] px-6">
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-3 shadow-[var(--shadow-soft)]">
            <img src="/images/proxyjob-icon.webp" alt="ProxyJob" width={56} height={56} decoding="async" className="h-14 w-14 animate-pulse object-contain" />
          </div>
          <p className="font-display text-sm font-bold tracking-wide text-slate-600">ProxyJob</p>
        </div>
      </main>
    );
  }

  return (
    <main
      id="main-content"
      onClick={() => {
        interactedRef.current = true;
      }}
      className="animate-pj-fade relative flex min-h-dvh flex-col overflow-hidden bg-[var(--surface-canvas)]"
    >
      <div className="pointer-events-none absolute -right-28 -top-28 h-80 w-80 rounded-full bg-artisan-200/45 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -left-28 h-96 w-96 rounded-full bg-client-200/45 blur-3xl" />

      <div className="relative flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-6 flex h-32 w-32 items-center justify-center rounded-[2rem] border border-slate-200/80 bg-white p-4 shadow-[var(--shadow-soft-lg)] ring-4 ring-white/80">
          <img
            src="/images/proxyjob-square.webp"
            alt="ProxyJob"
            width={96}
            height={96}
            decoding="async"
            className="h-full w-full object-contain"
          />
        </div>

        <h1 aria-label="ProxyJob" className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Proxy<span className="text-client-600">Job</span>
        </h1>
        <p className="mt-3 max-w-sm text-base font-medium leading-relaxed text-slate-500">
          Des services locaux de confiance, près de chez vous — côté Client comme côté Jobeur.
        </p>

        {netError && (
          <div role="alert" className="mt-5 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
            <span>{netError}</span>
            <button
              type="button"
              onClick={() => {
                setChecked(false);
                resolveSession();
              }}
              className="pj-interactive inline-flex min-h-11 items-center gap-1 rounded-xl bg-white px-3 py-1.5 font-semibold text-slate-800 shadow-xs hover:bg-slate-50"
            >
              <RotateCcw size={12} aria-hidden="true" /> Réessayer
            </button>
          </div>
        )}

        <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
          <Link
            href="/bienvenue"
            className="pj-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-client-600 px-6 py-3.5 text-base font-semibold text-white shadow-[var(--shadow-float-client)] hover:bg-client-700"
          >
            Commencer <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <Link
            href="/securite"
            className="pj-interactive flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 shadow-xs hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-sm"
          >
            <ShieldCheck size={18} aria-hidden="true" className="text-emerald-600" />
            Consignes de sécurité
          </Link>
        </div>
      </div>

      <p className="relative pb-8 text-center text-xs font-medium text-slate-400">
        Jobeurs locaux · Particuliers · Entreprises de proximité
      </p>
    </main>
  );
}
