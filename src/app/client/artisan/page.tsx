"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanProfileView } from "@/components/ArtisanProfileView";
import { Spinner } from "@/components/ui";

export default function ArtisanQueryPage() {
  return (
    <AppShell space="client" title="Profil jobeur">
      <Suspense fallback={<Spinner />}>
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
