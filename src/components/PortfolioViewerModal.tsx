"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PortfolioItem } from "@/lib/types";
import { useBodyScrollLock, useFocusTrap } from "@/lib/use-focus-trap";
import { safeImageSrc } from "@/lib/validation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeftRight,
  FolderOpen,
  Images,
  Maximize2,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type TabMode = "compare" | "gallery";

type NormalizedGalleryFolder = {
  id: string;
  title: string;
  description: string;
  images: string[];
};

/**
 * Visionneuse Portfolio Clean & Soft UI :
 * - Mode 1 : Comparateur Avant / Après par slide barre interactive (tous formats pris en charge sans rognage).
 * - Mode 2 : Dossiers galerie (cliquer pour ouvrir, max 10 photos, défilement horizontal, vue plein écran + zoom/dézoom).
 */
export function PortfolioViewerModal({
  items,
  initialMode,
  initialItemId,
  onClose,
}: {
  items: PortfolioItem[];
  initialMode?: TabMode;
  initialItemId?: string;
  onClose: () => void;
}) {
  const beforeAfterItems = useMemo(
    () => items.filter((p) => p.kind !== "gallery" && p.beforeUrl && p.afterUrl),
    [items]
  );

  const galleryFolders = useMemo<NormalizedGalleryFolder[]>(() => {
    const dedicated = items
      .filter((p) => p.kind === "gallery")
      .map((p) => {
        const imgs = (p.galleryUrls && p.galleryUrls.length > 0 ? p.galleryUrls : [p.afterUrl, p.beforeUrl])
          .filter(Boolean)
          .slice(0, 10);
        return {
          id: p.id,
          title: p.title || "Dossier galerie",
          description: p.description || "",
          images: imgs,
        };
      })
      .filter((f) => f.images.length > 0);

    if (dedicated.length > 0) return dedicated;

    // Fallback propre : regroupe les photos disponibles dans un dossier consultable en entier
    const fallbackImages = items
      .flatMap((p) => [p.beforeUrl, p.afterUrl, ...(p.galleryUrls ?? [])])
      .filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx)
      .slice(0, 10);

    if (fallbackImages.length === 0) return [];
    return [
      {
        id: "all-photos",
        title: "Toutes les réalisations",
        description: "Aperçu complet des photos du portfolio",
        images: fallbackImages,
      },
    ];
  }, [items]);

  const hasCompare = beforeAfterItems.length > 0;
  const hasGallery = galleryFolders.length > 0;

  const [tab, setTab] = useState<TabMode>(() => {
    if (initialMode === "gallery" && hasGallery) return "gallery";
    if (initialMode === "compare" && hasCompare) return "compare";
    if (initialItemId) {
      const target = items.find((i) => i.id === initialItemId);
      if (target?.kind === "gallery" && hasGallery) return "gallery";
    }
    return hasCompare ? "compare" : "gallery";
  });

  const [compareIdx, setCompareIdx] = useState(() => {
    if (!initialItemId) return 0;
    const found = beforeAfterItems.findIndex((i) => i.id === initialItemId);
    return found >= 0 ? found : 0;
  });

  const [openFolderId, setOpenFolderId] = useState<string | null>(() => {
    if (initialItemId) {
      const match = galleryFolders.find((f) => f.id === initialItemId);
      if (match) return match.id;
    }
    return galleryFolders.length === 1 ? galleryFolders[0].id : null;
  });

  // Grand format + Zoom/Dézoom
  const [zoomState, setZoomState] = useState<{ images: string[]; index: number; title: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const dragZoomRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const touchSwipeRef = useRef<number | null>(null);
  const zoomStageRef = useRef<HTMLDivElement>(null);

  // Slide barre Avant / Après
  const [splitPct, setSplitPct] = useState(50);
  const compareStageRef = useRef<HTMLDivElement>(null);
  const draggingSplitRef = useRef(false);

  // Carrousel horizontal dans le dossier
  const tabIdPrefix = useId();
  const stripRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const zoomDialogRef = useRef<HTMLDivElement>(null);

  const closeZoom = useCallback(() => {
    setZoomState(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useBodyScrollLock(true);
  useFocusTrap(modalRef, !zoomState, onClose);
  useFocusTrap(zoomDialogRef, Boolean(zoomState), closeZoom);

  useEffect(() => {
    if (!zoomState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setZoomState((z) => (z ? { ...z, index: Math.max(0, z.index - 1) } : z));
      } else if (e.key === "ArrowRight") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setZoomState((z) => (z ? { ...z, index: Math.min(z.images.length - 1, z.index + 1) } : z));
      } else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(2))));
      } else if (e.key === "-") {
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.5).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomState]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = compareStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(0, Math.min(100, Math.round(raw * 10) / 10)));
  }, []);

  const currentCompare = beforeAfterItems[compareIdx] ?? beforeAfterItems[0] ?? null;
  const activeFolder = galleryFolders.find((f) => f.id === openFolderId) ?? null;

  function scrollFolderStrip(dir: -1 | 1) {
    const el = stripRef.current;
    if (!el) return;
    const step = Math.max(240, el.clientWidth * 0.8);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * step, behavior: reduced ? "auto" : "smooth" });
  }

  function openFullImage(folder: NormalizedGalleryFolder, idx: number) {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setZoomState({ images: folder.images, index: idx, title: folder.title });
  }

  const stepZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3.5, Number((prev + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    const el = zoomStageRef.current;
    if (!el || !zoomState) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 0.25 : -0.25);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomState, stepZoom]);

  const content = (
    <div
      ref={modalRef}
      role="dialog"
      aria-modal="true"
      aria-label="Portfolio de réalisations"
      onClick={onClose}
      className="animate-pj-fade fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-sm sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-pj-slide flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        {/* Header modal + onglets des 2 modes */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-artisan-100 text-amber-900">
              <Images size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg">Portfolio</h2>
              <p className="text-[11px] font-semibold text-slate-500">
                Comparatif Avant / Après &amp; Dossiers galerie
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le portfolio"
            className="pj-interactive flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 text-slate-600 hover:bg-slate-100"
          >
            <X size={18} aria-hidden="true" />
          </button>

          <div
            role="tablist"
            aria-label="Modes d'affichage du portfolio"
            className="grid w-full grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1 sm:w-auto sm:min-w-[340px]"
          >
            <button
              id={`${tabIdPrefix}-tab-compare`}
              type="button"
              role="tab"
              aria-selected={tab === "compare"}
              aria-controls={`${tabIdPrefix}-panel-compare`}
              disabled={!hasCompare}
              onClick={() => setTab("compare")}
              onKeyDown={(e) => {
                if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && hasGallery) {
                  e.preventDefault();
                  setTab("gallery");
                  window.requestAnimationFrame(() => document.getElementById(`${tabIdPrefix}-tab-gallery`)?.focus());
                }
              }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-[color,background-color,box-shadow] duration-200 disabled:opacity-40 sm:text-sm ${
                tab === "compare"
                  ? "bg-white text-slate-900 shadow-xs ring-1 ring-artisan-300"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              Avant / Après
            </button>
            <button
              id={`${tabIdPrefix}-tab-gallery`}
              type="button"
              role="tab"
              aria-selected={tab === "gallery"}
              aria-controls={`${tabIdPrefix}-panel-gallery`}
              disabled={!hasGallery}
              onClick={() => setTab("gallery")}
              onKeyDown={(e) => {
                if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && hasCompare) {
                  e.preventDefault();
                  setTab("compare");
                  window.requestAnimationFrame(() => document.getElementById(`${tabIdPrefix}-tab-compare`)?.focus());
                }
              }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-[color,background-color,box-shadow] duration-200 disabled:opacity-40 sm:text-sm ${
                tab === "gallery"
                  ? "bg-white text-slate-900 shadow-xs ring-1 ring-client-200"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FolderOpen size={14} aria-hidden="true" />
              Galerie ({galleryFolders.length})
            </button>
          </div>
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* ── MODE 1 : AVANT / APRÈS PAR SLIDE BARRE TOUS FORMATS ── */}
          {tab === "compare" && currentCompare && (
            <div
              id={`${tabIdPrefix}-panel-compare`}
              role="tabpanel"
              aria-labelledby={`${tabIdPrefix}-tab-compare`}
              className="space-y-4"
            >
              {beforeAfterItems.length > 1 && (
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                  {beforeAfterItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCompareIdx(idx);
                        setSplitPct(50);
                      }}
                      className={`pj-interactive min-h-11 shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                        idx === compareIdx
                          ? "bg-slate-900 text-white shadow-xs"
                          : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {item.title}
                    </button>
                  ))}
                </div>
              )}

              {/* Zone interactive Avant / Après compatible tous ratios (portrait, paysage, carré) */}
              <div
                ref={compareStageRef}
                onPointerDown={(e) => {
                  draggingSplitRef.current = true;
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (!draggingSplitRef.current) return;
                  updateSplitFromClientX(e.clientX);
                }}
                onPointerUp={() => {
                  draggingSplitRef.current = false;
                }}
                onPointerCancel={() => {
                  draggingSplitRef.current = false;
                }}
                className="relative h-[44vh] min-h-[260px] max-h-[520px] w-full touch-none select-none overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-950 shadow-inner sm:h-[52vh]"
              >
                {/* Couche APRÈS (dessous, centrée et entièrement visible quel que soit le format) */}
                {safeImageSrc(currentCompare.afterUrl) && (
                  <img
                    src={safeImageSrc(currentCompare.afterUrl)}
                    alt={`${currentCompare.title} — Après`}
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
                  />
                )}

                {/* Couche AVANT (dessus, découpée à gauche selon splitPct sans jamais déformer l'image) */}
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  {safeImageSrc(currentCompare.beforeUrl) && (
                    <img
                      src={safeImageSrc(currentCompare.beforeUrl)}
                      alt={`${currentCompare.title} — Avant`}
                      draggable={false}
                      className="h-full w-full select-none object-contain"
                    />
                  )}
                </div>

                {/* Badges Avant / Après */}
                <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-semibold tracking-wide text-white backdrop-blur-sm">
                  AVANT
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-artisan-500 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-950 shadow-xs">
                  APRÈS
                </span>

                {/* Ligne de séparation + poignée */}
                <div
                  aria-hidden="true"
                  style={{ left: `${splitPct}%` }}
                  className="pointer-events-none absolute inset-y-0 -translate-x-1/2"
                >
                  <div className="h-full w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.6)]" />
                  <div className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-client-600 text-white shadow-lg">
                    <ChevronsLeftRight size={18} />
                  </div>
                </div>
              </div>

              {/* Slide barre synchronisée pour glisser finement au clavier ou au doigt */}
              <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-semibold text-slate-600">
                  <span>Avant ({Math.round(splitPct)}%)</span>
                  <span className="text-slate-600">Glissez la barre pour comparer</span>
                  <span>Après ({Math.round(100 - splitPct)}%)</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(splitPct)}
                  aria-label="Barre de comparaison Avant / Après"
                  aria-valuetext={`${Math.round(splitPct)}% Avant, ${Math.round(100 - splitPct)}% Après`}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  className="pj-range pj-range-artisan w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #0f172a 0%, #0f172a ${splitPct}%, #fbbf24 ${splitPct}%, #fbbf24 100%)`,
                  }}
                />
              </div>

              <div className="rounded-2xl bg-slate-50 p-4">
                <h3 className="font-display text-base font-bold text-slate-900">{currentCompare.title}</h3>
                {currentCompare.description && (
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{currentCompare.description}</p>
                )}
              </div>
            </div>
          )}

          {/* ── MODE 2 : DOSSIERS GALERIE (MAX 10 PHOTOS · HORIZONTAL + CLIC GRAND + ZOOM) ── */}
          {tab === "gallery" && (
            <div
              id={`${tabIdPrefix}-panel-gallery`}
              role="tabpanel"
              aria-labelledby={`${tabIdPrefix}-tab-gallery`}
              className="space-y-4"
            >
              {!activeFolder ? (
                <>
                  <p className="text-xs font-semibold text-slate-600">
                    Cliquez sur un dossier pour parcourir toutes ses photos en entier et zoomer.
                  </p>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {galleryFolders.map((folder) => {
                      const cover = safeImageSrc(folder.images[0]);
                      return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => setOpenFolderId(folder.id)}
                        className="soft-card-hover group flex flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white text-left"
                      >
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                          {cover && (
                            <img
                              src={cover}
                              alt={folder.title}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                            <Images size={12} aria-hidden="true" />
                            {folder.images.length} / 10 photos
                          </span>
                        </div>
                        <div className="flex items-center gap-3 p-4">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-client-50 text-client-600">
                            <FolderOpen size={18} aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-display text-sm font-bold text-slate-900">{folder.title}</p>
                            <p className="truncate text-xs text-slate-500">
                              {folder.description || "Ouvrir ce dossier galerie"}
                            </p>
                          </div>
                        </div>
                      </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {galleryFolders.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOpenFolderId(null)}
                          className="pj-interactive inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <ArrowLeft size={14} aria-hidden="true" /> Dossiers
                        </button>
                      )}
                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900 sm:text-base">
                          {activeFolder.title}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-600">
                          {activeFolder.images.length} / 10 photo{activeFolder.images.length > 1 ? "s" : ""} · Glissez à l&apos;horizontale ou cliquez pour zoomer
                        </p>
                      </div>
                    </div>

                    {activeFolder.images.length > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Défiler à gauche"
                          onClick={() => scrollFolderStrip(-1)}
                          className="pj-interactive flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        >
                          <ChevronLeft size={18} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Défiler à droite"
                          onClick={() => scrollFolderStrip(1)}
                          className="pj-interactive flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        >
                          <ChevronRight size={18} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Carrousel horizontal avec aperçu EN ENTIER (object-contain) */}
                  <div
                    ref={stripRef}
                    className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2"
                  >
                    {activeFolder.images.map((imgUrl, idx) => {
                      const safeImg = safeImageSrc(imgUrl);
                      return (
                      <button
                        key={`${activeFolder.id}-${idx}`}
                        type="button"
                        onClick={() => openFullImage(activeFolder, idx)}
                        aria-label={`Voir la photo ${idx + 1} sur ${activeFolder.images.length} en grand`}
                        className="group relative h-64 w-[86%] shrink-0 snap-center overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-950 sm:h-80 sm:w-[74%]"
                      >
                        {safeImg && (
                          <img
                            src={safeImg}
                            alt={`${activeFolder.title} — photo ${idx + 1}`}
                            loading="lazy"
                            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        )}
                        <span className="absolute bottom-3 left-3 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                          {idx + 1} / {activeFolder.images.length}
                        </span>
                        <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-900 shadow-xs">
                          <Maximize2 size={12} aria-hidden="true" /> Agrandir &amp; zoomer
                        </span>
                      </button>
                      );
                    })}
                  </div>

                  {activeFolder.description && (
                    <p className="rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {activeFolder.description}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── PLEIN ÉCRAN ZOOMABLE + DÉFILEMENT HORIZONTAL ── */}
      {zoomState && (
        <div
          ref={zoomDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu grand format : ${zoomState.title}`}
          onClick={(e) => {
            e.stopPropagation();
            closeZoom();
          }}
          className="animate-pj-fade fixed inset-0 z-[130] flex flex-col bg-slate-950/95 text-white"
        >
          {/* Barre d'outils Zoom & Navigation */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{zoomState.title}</p>
              <p className="text-[11px] text-white/75">
                Photo {zoomState.index + 1} / {zoomState.images.length} · Zoom {Math.round(zoom * 100)}%
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Dézoomer"
                onClick={() => stepZoom(-0.5)}
                disabled={zoom <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35"
              >
                <ZoomOut size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Réinitialiser le zoom"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="inline-flex h-11 items-center gap-1 rounded-xl bg-white/15 px-3 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                <RotateCcw size={13} aria-hidden="true" />
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoomer"
                onClick={() => stepZoom(0.5)}
                disabled={zoom >= 3.5}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-35"
              >
                <ZoomIn size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Fermer l'image en grand"
                onClick={closeZoom}
                className="ml-1 flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 text-white transition hover:bg-white/30"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Zone image zoomable / déplaçable / swipable */}
          <div
            ref={zoomStageRef}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={() => {
              if (zoom > 1) {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              } else {
                setZoom(2);
              }
            }}
            onPointerDown={(e) => {
              if (zoom > 1) {
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignoré si capture indisponible
                }
                setIsPanning(true);
                dragZoomRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              } else {
                touchSwipeRef.current = e.clientX;
              }
            }}
            onPointerMove={(e) => {
              if (dragZoomRef.current && zoom > 1) {
                setPan({
                  x: dragZoomRef.current.origX + (e.clientX - dragZoomRef.current.startX),
                  y: dragZoomRef.current.origY + (e.clientY - dragZoomRef.current.startY),
                });
              }
            }}
            onPointerUp={(e) => {
              if (dragZoomRef.current) {
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // ignoré
                }
                dragZoomRef.current = null;
                setIsPanning(false);
                return;
              }
              if (touchSwipeRef.current !== null && zoom === 1) {
                const dx = e.clientX - touchSwipeRef.current;
                touchSwipeRef.current = null;
                if (dx > 50 && zoomState.index > 0) {
                  setZoomState((z) => (z ? { ...z, index: z.index - 1 } : z));
                } else if (dx < -50 && zoomState.index < zoomState.images.length - 1) {
                  setZoomState((z) => (z ? { ...z, index: z.index + 1 } : z));
                }
              }
            }}
            onPointerCancel={(e) => {
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // ignoré
              }
              dragZoomRef.current = null;
              touchSwipeRef.current = null;
              setIsPanning(false);
            }}
            className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden p-4"
          >
            {safeImageSrc(zoomState.images[zoomState.index]) && (
              <img
                src={safeImageSrc(zoomState.images[zoomState.index])}
                alt={`${zoomState.title} — ${zoomState.index + 1}`}
                draggable={false}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transition: isPanning ? "none" : "transform 160ms ease-out",
                }}
                className={`max-h-[75vh] max-w-full rounded-2xl object-contain ${
                  zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
                }`}
              />
            )}

            {zoomState.images.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Photo précédente"
                  disabled={zoomState.index === 0}
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setZoomState((z) => (z ? { ...z, index: Math.max(0, z.index - 1) } : z));
                  }}
                  className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-25"
                >
                  <ChevronLeft size={22} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Photo suivante"
                  disabled={zoomState.index === zoomState.images.length - 1}
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setZoomState((z) =>
                      z ? { ...z, index: Math.min(z.images.length - 1, z.index + 1) } : z
                    );
                  }}
                  className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-25"
                >
                  <ChevronRight size={22} aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Miniatures horizontales en bas */}
          {zoomState.images.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="no-scrollbar flex items-center justify-start gap-2 overflow-x-auto border-t border-white/10 px-4 py-2.5 sm:justify-center"
            >
              {zoomState.images.map((url, idx) => {
                const safeThumb = safeImageSrc(url);
                return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setZoomState((z) => (z ? { ...z, index: idx } : z));
                  }}
                  aria-label={`Aller à la photo ${idx + 1}`}
                  className={`h-12 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    idx === zoomState.index ? "border-artisan-400 scale-105" : "border-transparent opacity-60 hover:opacity-100"
                  }`}
                >
                  {safeThumb && <img src={safeThumb} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (typeof document === "undefined") return content;
  return createPortal(content, document.body);
}
