"use client";

import { useParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ArtisanProfileView } from "@/components/ArtisanProfileView";

export default function ArtisanDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell space="client" title="Profil jobeur">
      <ArtisanProfileView id={id} />
    </AppShell>
  );
}
