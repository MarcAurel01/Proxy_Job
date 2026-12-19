"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { useBodyScrollLock, useFocusTrap } from "@/lib/use-focus-trap";
import { safeImageSrc } from "@/lib/validation";

type LightboxImage = { src: string; alt?: string };

/**
 * Visionneuse d'images plein écran accessible (ARIA dialog + transitions fluides).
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
  const [failedSrcs, setFailedSrcs] = useState<Record<number, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const handleClose = useCallback(() => {
    onClose();
  }, [onClose]);

  useFocusTrap(dialogRef, true, handleClose);
  useBodyScrollLock(true);

  useEffect(() => {
    setIndex(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setIndex((i) => Math.min(images.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [images.length]);

  useEffect(() => {
    if (gallery && listRef.current) {
      const el = listRef.current.children[index] as HTMLElement | undefined;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
  }, [index, gallery]);

  const image = images[index];
  const singleSrc = safeImageSrc(image?.src);

  const content = (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={image?.alt || "Visionneuse d'image"}
      className="animate-pj-fade fixed inset-0 z-[120] flex flex-col bg-slate-950/95 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <span className="text-sm font-semibold text-white/80">
          {gallery && images.length > 1 ? `${index + 1} / ${images.length}` : ""}
        </span>
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white transition-transform hover:bg-white/25 active:scale-95"
          aria-label="Fermer"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      {gallery && images.length > 1 ? (
        <div className="no-scrollbar relative flex-1 overflow-y-auto">
          <div ref={listRef} className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-4">
            {images.map((img, i) => {
              const safeSrc = safeImageSrc(img.src);
              return (
              <button
                type="button"
                key={i}
                onClick={(e) => {
                  e.stopPropagation();
                  setIndex(i);
                }}
                className={`flex w-full max-w-2xl flex-col items-center gap-2 rounded-3xl bg-white/5 p-2.5 text-left transition ${
                  i === index ? "ring-2 ring-artisan-500" : "opacity-80 hover:opacity-100"
                }`}
              >
                {failedSrcs[i] || !safeSrc ? (
                  <div className="flex aspect-[16/10] min-h-[12rem] w-full flex-col items-center justify-center gap-2 rounded-2xl bg-white/5 text-white/60">
                    <ImageOff size={28} aria-hidden="true" />
                    <span className="text-xs">Image indisponible</span>
                  </div>
                ) : (
                  <div className="flex aspect-[16/10] max-h-[72vh] w-full items-center justify-center overflow-hidden rounded-2xl bg-white/5">
                    <img
                      src={safeSrc}
                      alt={img.alt ?? ""}
                      loading="lazy"
                      onError={() => setFailedSrcs((prev) => ({ ...prev, [i]: true }))}
                      className="h-full w-full object-contain"
                    />
                  </div>
                )}
                {img.alt && <p className="px-2 pb-1 text-center text-xs font-semibold text-white/75">{img.alt}</p>}
              </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
          <div className="animate-pj-slide flex w-full max-w-2xl flex-col items-center gap-3">
            {failedSrcs[index] || !singleSrc ? (
              <div className="flex aspect-[4/3] min-h-[14rem] w-full max-w-xs flex-col items-center justify-center gap-2 rounded-3xl bg-white/5 text-white/60">
                <ImageOff size={32} aria-hidden="true" />
                <span className="text-xs">Image indisponible</span>
              </div>
            ) : (
              <div className="flex aspect-[4/3] max-h-[78vh] w-full items-center justify-center overflow-hidden rounded-3xl bg-white/5">
                <img
                  src={singleSrc}
                  alt={image?.alt ?? ""}
                  onError={() => setFailedSrcs((prev) => ({ ...prev, [index]: true }))}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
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
            className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95 disabled:opacity-30"
            aria-label="Précédent"
          >
            <ChevronLeft size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => Math.min(images.length - 1, i + 1));
            }}
            disabled={index === images.length - 1}
            className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95 disabled:opacity-30"
            aria-label="Suivant"
          >
            <ChevronRight size={22} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}
