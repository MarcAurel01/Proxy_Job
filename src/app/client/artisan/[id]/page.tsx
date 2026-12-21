"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanProfileSkeleton, ArtisanProfileView } from "@/components/ArtisanProfileView";

export default function ArtisanDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell space="client" allowAnySpace title="Profil jobeur">
      <Suspense fallback={<ArtisanProfileSkeleton />}>
        <ArtisanProfileView id={id} />
      </Suspense>
    </AppShell>
  );
}
