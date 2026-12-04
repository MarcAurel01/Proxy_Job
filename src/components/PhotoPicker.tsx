"use client";

import { useId, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { fileToDataUrl } from "@/lib/image";

/**
 * Sélecteur de photo : bouton "Joindre une photo" qui ouvre le sélecteur de
 * fichier, redimensionne/compresse l'image et la renvoie en data URL via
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

  const previewCls = small ? "h-12 w-12 rounded-xl" : "h-16 w-16 rounded-2xl";

  return (
    <div className="flex flex-wrap items-center gap-3">
      {value ? (
        <div className="relative shrink-0">
          <img
            src={value}
            alt="Aperçu"
            loading="lazy"
            className={`${previewCls} border border-slate-200 object-cover shadow-xs`}
          />
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white shadow-sm transition-transform active:scale-90"
            aria-label="Retirer la photo"
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <div
          className={`${previewCls} flex shrink-0 items-center justify-center border-2 border-dashed border-slate-200 bg-slate-50 text-slate-400`}
        >
          <ImageIcon size={small ? 17 : 21} />
        </div>
      )}
      <label
        htmlFor={id}
        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white font-semibold text-slate-700 shadow-xs transition-transform active:scale-95 hover:border-client-300 ${
          small ? "px-3.5 py-2 text-xs" : "px-4 py-2.5 text-sm"
        }`}
      >
        {busy ? <Loader2 size={15} className="animate-spin text-client-600" /> : <Camera size={15} className="text-client-600" />}
        {busy ? "Traitement…" : value ? "Changer" : label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={pick}
        disabled={busy}
      />
      {err && <p role="alert" className="w-full text-xs font-semibold text-red-600">{err}</p>}
    </div>
  );
}
