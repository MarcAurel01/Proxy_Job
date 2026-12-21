"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanProfileSkeleton, ArtisanProfileView } from "@/components/ArtisanProfileView";

export default function ArtisanQueryPage() {
  return (
    <AppShell space="client" allowAnySpace title="Profil jobeur">
      <Suspense fallback={<ArtisanProfileSkeleton />}>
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
