"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanProfileView } from "@/components/ArtisanProfileView";

function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Chargement du profil" className="grid animate-pulse grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="h-56 rounded-3xl bg-slate-200" />
        <div className="h-12 rounded-2xl bg-slate-200" />
      </div>
      <div className="space-y-4 lg:col-span-7">
        <div className="h-36 rounded-3xl bg-slate-200" />
        <div className="h-36 rounded-3xl bg-slate-100" />
      </div>
    </div>
  );
}

export default function ArtisanQueryPage() {
  return (
    <AppShell space="client" title="Profil jobeur">
      <Suspense fallback={<ProfileSkeleton />}>
        <ArtisanFromQuery />
      </Suspense>
    </AppShell>
  );
}

function ArtisanFromQuery() {
  const params = useSearchParams();
  const id = params.get("id");
  return <ArtisanProfileView id={id} />;
}
