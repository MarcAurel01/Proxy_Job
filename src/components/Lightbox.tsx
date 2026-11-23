"use client";

import { useEffect, useRef, useState } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

type LightboxImage = { src: string; alt?: string };

/**
 * Visionneuse d&apos;images plein écran.
 * - Mode unique : une seule image, centrée, fermeture par X ou clic sur le fond.
 * - Mode galerie : défilement vertical (comme une galerie), fermeture par X.
 */
export function Lightbox({
  images,
  initialIndex = 0,
  onClose,
  gallery = false,
}: {
  images: LightboxImage[];
  initialIndex?: number;
  onClose: () => void;
  gallery?: boolean;
}) {
  const [index, setIndex] = useState(initialIndex);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setIndex((i) => Math.min(images.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, images.length]);

  // En mode galerie : amène l&apos;image cliquée au centre du défilement.
  useEffect(() => {
    if (gallery && listRef.current) {
      const el = listRef.current.children[index] as HTMLElement | undefined;
      el?.scrollIntoView({ behavior: "auto", block: "center" });
    }
  }, [index, gallery]);

  const image = images[index];

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black/95" onClick={onClose}>
      {/* Barre supérieure */}
      <div className="flex items-center justify-between p-4">
        <span className="text-sm font-bold text-white/80">
          {gallery && images.length > 1 ? `${index + 1} / ${images.length}` : ""}
        </span>
        <button
          onClick={onClose}
          className="rounded-full bg-white/10 p-2 text-white transition hover:bg-white/20"
          aria-label="Fermer"
        >
          <X size={22} />
        </button>
      </div>

      {gallery && images.length > 1 ? (
        /* ── Galerie verticale ── */
        <div className="relative flex-1 overflow-y-auto no-scrollbar">
          <div ref={listRef} className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-4">
            {images.map((img, i) => (
              <div
                key={i}
                onClick={(e) => e.stopPropagation()}
                className={`flex w-full max-w-md flex-col items-center gap-2 rounded-2xl bg-white/5 p-2 transition ${
                  i === index ? "ring-2 ring-artisan-400" : ""
                }`}
              >
                <img src={img.src} alt={img.alt ?? ""} className="max-h-[70vh] w-full rounded-xl object-contain" />
                {img.alt && <p className="px-2 pb-1 text-center text-xs font-semibold text-white/70">{img.alt}</p>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ── Image unique ── */
        <div className="flex flex-1 items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
          <div className="flex max-w-md flex-col items-center gap-3">
            <img src={image?.src} alt={image?.alt ?? ""} className="max-h-[80vh] w-full rounded-2xl object-contain" />
            {image?.alt && <p className="text-center text-sm font-semibold text-white/70">{image.alt}</p>}
          </div>
        </div>
      )}

      {/* Flèches latérales (si plusieurs images, hors mode galerie verticale) */}
      {!gallery && images.length > 1 && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => Math.max(0, i - 1));
            }}
            disabled={index === 0}
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white disabled:opacity-30"
            aria-label="Précédent"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => Math.min(images.length - 1, i + 1));
            }}
            disabled={index === images.length - 1}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2.5 text-white disabled:opacity-30"
            aria-label="Suivant"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}
    </div>
  );
}
