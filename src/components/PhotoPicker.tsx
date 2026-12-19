"use client";

import { useId, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { fileToDataUrl } from "@/lib/image";
import { safeImageSrc } from "@/lib/validation";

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
  hidePreview = false,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  small?: boolean;
  hidePreview?: boolean;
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
  const safeValue = safeImageSrc(value);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {!hidePreview &&
        (safeValue ? (
          <div className="relative shrink-0">
            <img
              src={safeValue}
              alt="Aperçu"
              width={small ? 48 : 64}
              height={small ? 48 : 64}
              loading="lazy"
              className={`${previewCls} border border-slate-200 object-cover shadow-xs`}
            />
            <button
              type="button"
              onClick={() => onChange("")}
              className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center rounded-full text-white"
              aria-label="Retirer la photo"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 shadow-sm transition-transform active:scale-90">
                <X size={13} aria-hidden="true" />
              </span>
            </button>
          </div>
        ) : (
          <div
            className={`${previewCls} flex shrink-0 items-center justify-center border-2 border-dashed border-slate-200 bg-slate-50 text-slate-400`}
          >
            <ImageIcon size={small ? 17 : 21} />
          </div>
        ))}
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif"
        className="peer sr-only"
        onChange={pick}
        disabled={busy}
      />
      <label
        htmlFor={id}
        aria-disabled={busy}
        className={`pj-interactive inline-flex min-h-11 items-center gap-2 rounded-2xl border border-slate-200/80 bg-white font-semibold text-slate-700 shadow-xs peer-focus-visible:ring-2 peer-focus-visible:ring-client-500/70 peer-focus-visible:ring-offset-2 ${
          busy
            ? "pointer-events-none opacity-60"
            : "cursor-pointer hover:-translate-y-0.5 hover:border-client-300 hover:shadow-sm"
        } ${small ? "px-3.5 py-2 text-xs" : "px-4 py-2.5 text-sm"}`}
      >
        {busy ? <Loader2 size={15} aria-hidden="true" className="animate-spin text-client-600" /> : <Camera size={15} aria-hidden="true" className="text-client-600" />}
        {busy ? "Traitement…" : hidePreview ? (safeValue ? "Changer la photo" : label) : safeValue ? "Changer" : label}
      </label>
      {hidePreview && safeValue && (
        <button
          type="button"
          onClick={() => onChange("")}
          disabled={busy}
          className={`pj-btn min-h-11 rounded-2xl border border-red-200 bg-red-50/80 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 ${
            small ? "px-3.5 py-2 text-xs" : "px-4 py-2.5 text-sm"
          }`}
        >
          <X size={15} aria-hidden="true" /> Retirer la photo
        </button>
      )}
      {err && <p role="alert" className="w-full text-xs font-semibold text-red-700">{err}</p>}
    </div>
  );
}
