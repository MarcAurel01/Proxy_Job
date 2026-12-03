"use client";

import { useId, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { fileToDataUrl } from "@/lib/image";

/**
 * Sélecteur de photo : bouton "Joindre une photo" qui ouvre le sélecteur de
 * fichier, redimensionne/compresse l&apos;image et la renvoie en data URL via
 * `onChange`. Affiche un aperçu avec possibilité de retirer la photo.
 */
export function PhotoPicker({
  value,
  onChange,
  label = "Joindre une photo",
  small = false,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  small?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr("");
    setBusy(true);
    try {
      const url = await fileToDataUrl(f);
      onChange(url);
    } catch (ex) {
      setErr((ex as Error).message || "Fichier image invalide.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const previewCls = small ? "h-11 w-11 rounded-lg" : "h-16 w-16 rounded-xl";

  return (
    <div className="flex items-center gap-3">
      {value ? (
        <div className="relative shrink-0">
          <img src={value} alt="Aperçu" className={`${previewCls} border border-gray-200 object-cover`} />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute -right-1.5 -top-1.5 rounded-full bg-gray-900 p-0.5 text-white"
            aria-label="Retirer la photo"
          >
            <X size={12} />
          </button>
        </div>
      ) : (
        <div className={`${previewCls} flex shrink-0 items-center justify-center border-2 border-dashed border-gray-300 text-gray-400`}>
          <ImageIcon size={small ? 16 : 20} />
        </div>
      )}
      <label
        htmlFor={id}
        className={`flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 bg-white text-gray-700 transition active:scale-95 ${
          small ? "px-2.5 py-1.5 text-xs" : "px-4 py-2.5 text-sm"
        } font-semibold hover:border-client-300`}
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
        {busy ? "Traitement…" : value ? "Changer" : label}
      </label>
      <input ref={inputRef} id={id} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={pick} disabled={busy} />
      {err && <p className="text-xs font-semibold text-red-600">{err}</p>}
    </div>
  );
}
