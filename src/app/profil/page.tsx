"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SessionProvider, useSession } from "@/components/AppShell";
import { Avatar, Badge, Spinner } from "@/components/ui";
import { PhotoPicker } from "@/components/PhotoPicker";
import { Lightbox } from "@/components/Lightbox";
import { api } from "@/lib/api-client";
import { validatePhone } from "@/lib/validation";
import { ShieldCheck, LogOut, CheckCircle2, Wrench, Home, ArrowRight, KeyRound, Users } from "lucide-react";
import type { Space } from "@/lib/types";

export default function ProfilPage() {
  return (
    <SessionProvider>
      <ProfilView />
    </SessionProvider>
  );
}

function ProfilView() {
  const { me, loading: sessionLoading, refresh, logout } = useSession();
  const [form, setForm] = useState<{ name: string; phone: string; city: string; bio: string; avatar: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activating, setActivating] = useState<Space | null>(null);
  const [avatarView, setAvatarView] = useState(false);

  useEffect(() => {
    if (!sessionLoading && !me) {
      window.location.href = "/auth";
      return;
    }
    if (me && !form) {
      setForm({
        name: me.user.name,
        phone: me.user.phone,
        city: me.user.city ?? "",
        bio: me.user.bio ?? "",
        avatar: me.user.avatar ?? "",
      });
    }
  }, [me, form, sessionLoading]);

  if (sessionLoading || !me || !form) return <Spinner />;

  const hasClient = me.spaces.includes("client");
  const hasArtisan = me.spaces.includes("artisan");

  async function save() {
    setError("");
    if (form?.phone) {
      const phoneCheck = validatePhone(form.phone);
      if (!phoneCheck.ok) {
        setError(phoneCheck.error);
        return;
      }
    }
    setBusy(true);
    try {
      await api("/api/auth/update", {
        method: "POST",
        body: JSON.stringify({ ...form }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function activateClientSpace() {
    setError("");
    setActivating("client");
    try {
      await api("/api/spaces", { method: "POST", body: JSON.stringify({ space: "client" }) });
      await refresh();
      window.location.href = "/client";
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setActivating(null);
    }
  }

  const inputCls =
    "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-client-500 focus:ring-2 focus:ring-client-100";

  return (
    <div className="mx-auto min-h-screen max-w-md bg-gray-50">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 backdrop-blur">
        <div className="px-4 py-3">
          <p className="text-lg font-extrabold text-gray-900">Mon compte</p>
        </div>
      </header>

      <main className="space-y-4 px-4 py-4 pb-16">
        <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-br from-client-600 to-client-700 p-5 text-white">
          {form.avatar ? (
            <button onClick={() => setAvatarView(true)} className="shrink-0 transition active:scale-95">
              <Avatar name={me.user.name} src={form.avatar} size="xl" />
            </button>
          ) : (
            <Avatar name={me.user.name} size="xl" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold">{me.user.name}</p>
            <p className="text-sm text-client-100">{me.user.email || me.user.phone}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {me.user.emailVerified && (
                <Badge tone="yellow">
                  <CheckCircle2 size={12} /> Email vérifié
                </Badge>
              )}
              {me.user.phoneVerified && (
                <Badge tone="yellow">
                  <CheckCircle2 size={12} /> Téléphone vérifié
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Espaces activés */}
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-gray-900">Mes espaces activés</h2>
          <div className="grid grid-cols-2 gap-2">
            <div
              className={`flex items-center gap-2 rounded-xl border-2 px-3 py-3 ${
                hasClient ? "border-client-500 bg-client-50" : "border-gray-100 bg-gray-50 opacity-60"
              }`}
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${hasClient ? "bg-client-600 text-white" : "bg-gray-200 text-gray-500"}`}>
                <Home size={17} />
              </span>
              <div>
                <p className="text-sm font-bold text-gray-900">Client</p>
                <p className="text-[10px] text-gray-500">{hasClient ? "Activé ✓" : "Non activé"}</p>
              </div>
            </div>
            <div
              className={`flex items-center gap-2 rounded-xl border-2 px-3 py-3 ${
                hasArtisan ? "border-artisan-500 bg-artisan-50" : "border-gray-100 bg-gray-50 opacity-60"
              }`}
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${hasArtisan ? "bg-artisan-500 text-gray-900" : "bg-gray-200 text-gray-500"}`}>
                <Wrench size={17} />
              </span>
              <div>
                <p className="text-sm font-bold text-gray-900">Artisan</p>
                <p className="text-[10px] text-gray-500">{hasArtisan ? "Activé ✓" : "Non activé"}</p>
              </div>
            </div>
          </div>
          {hasClient && hasArtisan && (
            <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-gray-400">
              <Users size={13} className="mt-0.5 shrink-0" />
              Vos deux espaces sont actifs : le sélecteur Client ⇄ Artisan est disponible dans l&apos;en-tête de
              l&apos;application pour basculer sans reconnexion.
            </p>
          )}
        </section>

        {/* Parcours : Devenir Artisan */}
        {hasClient && !hasArtisan && (
          <section className="rounded-2xl border border-artisan-300 bg-artisan-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-artisan-500 text-gray-900">
                <Wrench size={20} />
              </span>
              <div className="flex-1">
                <p className="text-sm font-bold text-gray-900">Devenir Artisan</p>
                <p className="text-xs text-gray-600">
                  Proposez vos services à proximité — même compte, aucun nouveau mot de passe.
                </p>
              </div>
            </div>
            <Link
              href="/devenir-artisan"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-artisan-500 px-4 py-3 text-sm font-bold text-gray-900 transition active:scale-95"
            >
              Configurer mon profil Artisan <ArrowRight size={15} />
            </Link>
          </section>
        )}

        {/* Parcours : Activer l&apos;espace Client */}
        {hasArtisan && !hasClient && (
          <section className="rounded-2xl border border-client-200 bg-client-50 p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-client-600 text-white">
                <Home size={20} />
              </span>
              <div className="flex-1">
                <p className="text-sm font-bold text-gray-900">Activer l&apos;espace Client</p>
                <p className="text-xs text-gray-600">
                  Trouvez des artisans près de chez vous — même compte, aucun nouveau mot de passe.
                </p>
              </div>
            </div>
            <button
              onClick={activateClientSpace}
              disabled={activating === "client"}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-client-600 px-4 py-3 text-sm font-bold text-white transition active:scale-95 disabled:opacity-60"
            >
              <KeyRound size={15} /> {activating === "client" ? "Activation…" : "Activer mon espace Client"}
            </button>
          </section>
        )}

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-gray-900">Photo de profil</h2>
          <PhotoPicker value={form.avatar} onChange={(v) => setForm({ ...form, avatar: v })} label="Choisir une photo" />
        </section>

        <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-bold text-gray-900">Informations personnelles</h2>
          <div>
            <label htmlFor="profil-name" className="mb-1.5 block text-sm font-bold text-gray-700">Nom complet</label>
            <input id="profil-name" className={inputCls} value={form.name} onChange={(e) => { setForm({ ...form, name: e.target.value }); if (error) setError(""); }} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="profil-phone" className="mb-1.5 block text-sm font-bold text-gray-700">Téléphone</label>
              <input id="profil-phone" type="tel" className={inputCls} value={form.phone} onChange={(e) => { setForm({ ...form, phone: e.target.value }); if (error) setError(""); }} />
            </div>
            <div>
              <label htmlFor="profil-city" className="mb-1.5 block text-sm font-bold text-gray-700">Ville</label>
              <input id="profil-city" className={inputCls} value={form.city} onChange={(e) => { setForm({ ...form, city: e.target.value }); if (error) setError(""); }} />
            </div>
          </div>
          <div>
            <label htmlFor="profil-bio" className="mb-1.5 block text-sm font-bold text-gray-700">Bio</label>
            <textarea id="profil-bio" className={inputCls} rows={3} value={form.bio} onChange={(e) => { setForm({ ...form, bio: e.target.value }); if (error) setError(""); }} />
          </div>
          {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
          {saved && <p role="status" className="text-sm font-bold text-green-700">✓ Profil enregistré</p>}
          <button
            onClick={save}
            disabled={busy}
            className="w-full rounded-xl bg-client-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? "Enregistrement…" : "Enregistrer"}
          </button>
        </section>

        {hasArtisan && (
          <Link
            href="/artisan/profil"
            className="flex items-center justify-center rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-700"
          >
            🛠️ Gérer mon profil professionnel
          </Link>
        )}

        <Link href="/securite" className="flex items-center gap-3 rounded-2xl border border-green-100 bg-green-50 p-4">
          <ShieldCheck size={20} className="shrink-0 text-green-600" />
          <div>
            <p className="text-sm font-bold text-green-800">Mise en garde & conseils de sécurité</p>
            <p className="text-xs text-green-700">Lire les recommandations ProxiJob</p>
          </div>
        </Link>

        <button
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-100 bg-red-50 px-4 py-3.5 text-sm font-bold text-red-600 transition active:scale-95"
        >
          <LogOut size={16} /> Se déconnecter
        </button>
      </main>

      {avatarView && form.avatar && (
        <Lightbox images={[{ src: form.avatar, alt: me.user.name }]} onClose={() => setAvatarView(false)} />
      )}
    </div>
  );
}
