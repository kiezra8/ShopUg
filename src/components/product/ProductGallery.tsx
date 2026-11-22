"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SafeImage } from "@/components/ui/SafeImage";
import { ChevronLeft, ChevronRight, Expand, X, ZoomIn, ZoomOut } from "lucide-react";
import { ProductImage } from "@/types/marketplace";
import { getProductViews, ProductView } from "@/lib/utils/productViews";

interface ProductGalleryProps {
  images: ProductImage[];
  productName: string;
}

/** One view, rendered with its crop (zoom + focal point) */
const ViewImage: React.FC<{ view: ProductView; sizes: string; priority?: boolean; extraZoom?: number; extraFocus?: string; contain?: boolean }> = ({
  view,
  sizes,
  priority,
  extraZoom = 1,
  extraFocus,
  contain,
}) => (
  <SafeImage
    src={view.image_url}
    alt={view.alt_text}
    fill
    priority={priority}
    sizes={sizes}
    draggable={false}
    className={`${contain && view.zoom === 1 && extraZoom === 1 ? "object-contain" : "object-cover"} transition-transform duration-300 select-none`}
    style={{
      transform: `scale(${view.zoom * extraZoom})`,
      transformOrigin: extraFocus || view.focus,
      objectPosition: view.focus,
    }}
  />
);

/** Horizontal swipe detection for touch screens */
function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!start.current) return;
      const dx = e.changedTouches[0].clientX - start.current.x;
      const dy = e.changedTouches[0].clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? onLeft : onRight)();
    },
  };
}

export const ProductGallery: React.FC<ProductGalleryProps> = ({ images, productName }) => {
  const views = useMemo(() => getProductViews({ images, name: productName }), [images, productName]);
  const [idx, setIdx] = useState(0);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [viewerZoom, setViewerZoom] = useState<{ on: boolean; focus: string }>({ on: false, focus: "50% 50%" });

  const count = views.length;
  const next = useCallback(() => setIdx((i) => (i + 1) % count), [count]);
  const prev = useCallback(() => setIdx((i) => (i - 1 + count) % count), [count]);
  const swipe = useSwipe(next, prev);
  const active = views[idx];

  useEffect(() => setViewerZoom({ on: false, focus: "50% 50%" }), [idx, isViewerOpen]);

  // Keyboard navigation + scroll lock in the full-screen viewer
  useEffect(() => {
    if (!isViewerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsViewerOpen(false);
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isViewerOpen, next, prev]);

  const toggleViewerZoom = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setViewerZoom((z) => (z.on ? { on: false, focus: "50% 50%" } : { on: true, focus: `${x}% ${y}%` }));
  };

  const arrowBtn =
    "absolute top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-gray-900 shadow-md flex items-center justify-center transition";

  return (
    <>
      <div className="flex flex-col-reverse md:flex-row gap-3 sm:gap-4">
        {/* Thumbnails — all 5 views */}
        <div className="flex md:flex-col gap-2 overflow-x-auto md:overflow-y-auto no-scrollbar shrink-0" role="tablist" aria-label="Product views">
          {views.map((view, i) => (
            <button
              key={view.id}
              type="button"
              role="tab"
              aria-selected={idx === i}
              onClick={() => setIdx(i)}
              className={`relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg overflow-hidden border-2 transition ${
                idx === i ? "border-emerald-700 shadow-sm" : "border-gray-200 hover:border-gray-400 opacity-80 hover:opacity-100"
              }`}
              aria-label={`Show ${view.label}`}
            >
              <ViewImage view={view} sizes="80px" />
              <span className="absolute bottom-0 inset-x-0 bg-black/55 text-white text-[9px] font-bold leading-tight py-0.5 text-center truncate px-0.5">
                {view.label}
              </span>
            </button>
          ))}
        </div>

        {/* Main image — tap to open full screen, swipe to change view */}
        <div
          className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-50 border border-gray-200 shadow-xs cursor-zoom-in"
          onClick={() => setIsViewerOpen(true)}
          {...swipe}
        >
          <ViewImage view={active} sizes="(max-width: 768px) 100vw, 50vw" priority={idx === 0} />

          <span className="absolute top-3 left-3 z-10 text-[11px] font-bold bg-black/65 text-white px-2.5 py-1 rounded-full">
            {active.label}
          </span>
          <span className="absolute top-3 right-3 z-10 text-[11px] font-bold bg-white/90 text-gray-900 px-2.5 py-1 rounded-full flex items-center gap-1">
            <Expand size={12} /> {idx + 1} / {count}
          </span>

          <button type="button" onClick={(e) => { e.stopPropagation(); prev(); }} className={`${arrowBtn} left-3`} aria-label="Previous view">
            <ChevronLeft size={20} />
          </button>
          <button type="button" onClick={(e) => { e.stopPropagation(); next(); }} className={`${arrowBtn} right-3`} aria-label="Next view">
            <ChevronRight size={20} />
          </button>

          {/* Dots */}
          <div className="absolute bottom-3 inset-x-0 z-10 flex justify-center gap-1.5">
            {views.map((v, i) => (
              <span key={v.id} className={`h-1.5 rounded-full transition-all ${i === idx ? "w-5 bg-white" : "w-1.5 bg-white/60"}`} />
            ))}
          </div>
        </div>
      </div>

      {/* Full-screen viewer */}
      {isViewerOpen && (
        <div className="fixed inset-0 z-[70] bg-black/95 flex flex-col" role="dialog" aria-modal="true" aria-label={`${productName} photos`}>
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{productName}</p>
              <p className="text-xs text-gray-300">
                {active.label} · {idx + 1} of {count}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewerZoom((z) => ({ on: !z.on, focus: "50% 50%" }))}
                className="p-2 rounded-full hover:bg-white/10"
                aria-label={viewerZoom.on ? "Zoom out" : "Zoom in"}
              >
                {viewerZoom.on ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
              </button>
              <button type="button" onClick={() => setIsViewerOpen(false)} className="p-2 rounded-full hover:bg-white/10" aria-label="Close">
                <X size={22} />
              </button>
            </div>
          </div>

          <div className="relative flex-1 overflow-hidden" {...swipe}>
            <div
              className={`absolute inset-0 ${viewerZoom.on ? "cursor-zoom-out" : "cursor-zoom-in"}`}
              onClick={toggleViewerZoom}
            >
              <ViewImage
                view={active}
                sizes="100vw"
                contain
                extraZoom={viewerZoom.on ? 2.2 : 1}
                extraFocus={viewerZoom.on ? viewerZoom.focus : undefined}
              />
            </div>
            <button type="button" onClick={prev} className={`${arrowBtn} left-3`} aria-label="Previous view">
              <ChevronLeft size={20} />
            </button>
            <button type="button" onClick={next} className={`${arrowBtn} right-3`} aria-label="Next view">
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="flex justify-center gap-2 p-3 overflow-x-auto no-scrollbar">
            {views.map((view, i) => (
              <button
                key={view.id}
                type="button"
                onClick={() => setIdx(i)}
                className={`relative w-14 h-14 shrink-0 rounded-md overflow-hidden border-2 ${
                  i === idx ? "border-white" : "border-transparent opacity-60 hover:opacity-100"
                }`}
                aria-label={`Show ${view.label}`}
              >
                <ViewImage view={view} sizes="56px" />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
