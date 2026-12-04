"use client";

import { useEffect, useRef, useState } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

type LightboxImage = { src: string; alt?: string };

/**
 * Visionneuse d'images plein écran.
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

  useEffect(() => {
    if (gallery && listRef.current) {
      const el = listRef.current.children[index] as HTMLElement | undefined;
      el?.scrollIntoView({ behavior: "auto", block: "center" });
    }
  }, [index, gallery]);

  const image = images[index];

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95 backdrop-blur-sm" onClick={onClose}>
      <div className="flex items-center justify-between p-4">
        <span className="text-sm font-bold text-white/80">
          {gallery && images.length > 1 ? `${index + 1} / ${images.length}` : ""}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition-transform hover:bg-white/25 active:scale-95"
          aria-label="Fermer"
        >
          <X size={20} />
        </button>
      </div>

      {gallery && images.length > 1 ? (
        <div className="no-scrollbar relative flex-1 overflow-y-auto">
          <div ref={listRef} className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-4">
            {images.map((img, i) => (
              <div
                key={i}
                onClick={(e) => e.stopPropagation()}
                className={`flex w-full max-w-2xl flex-col items-center gap-2 rounded-3xl bg-white/5 p-2.5 transition ${
                  i === index ? "ring-2 ring-artisan-500" : ""
                }`}
              >
                <img src={img.src} alt={img.alt ?? ""} className="max-h-[72vh] w-full rounded-2xl object-contain" />
                {img.alt && <p className="px-2 pb-1 text-center text-xs font-semibold text-white/75">{img.alt}</p>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
          <div className="flex max-w-2xl flex-col items-center gap-3">
            <img src={image?.src} alt={image?.alt ?? ""} className="max-h-[80vh] w-full rounded-3xl object-contain" />
            {image?.alt && <p className="text-center text-sm font-semibold text-white/75">{image.alt}</p>}
          </div>
        </div>
      )}

      {!gallery && images.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => Math.max(0, i - 1));
            }}
            disabled={index === 0}
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white disabled:opacity-30"
            aria-label="Précédent"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => Math.min(images.length - 1, i + 1));
            }}
            disabled={index === images.length - 1}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white disabled:opacity-30"
            aria-label="Suivant"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}
    </div>
  );
}
