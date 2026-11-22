"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSiteContent } from "@/context/SiteContentContext";
import { SafeImage } from "@/components/ui/SafeImage";

export const HeroCarousel: React.FC = () => {
  // Slides are managed by the admin (Admin → Carousel & Images)
  const { heroSlides: HERO_SLIDES, loading } = useSiteContent();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  // Each photo's real shape (width ÷ height), measured when it loads
  const [ratios, setRatios] = useState<Record<string, number>>({});

  const count = HERO_SLIDES.length;
  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (count ? (prev + 1) % count : 0));
  }, [count]);

  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) => (count ? (prev - 1 + count) % count : 0));
  }, [count]);

  // Keep the index valid when the admin removes slides
  useEffect(() => {
    if (currentSlide >= count) setCurrentSlide(0);
  }, [count, currentSlide]);

  useEffect(() => {
    if (!isPaused && count > 1) {
      timerRef.current = setInterval(nextSlide, 4500);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, nextSlide, count]);

  const handleTouchStart = (e: React.TouchEvent) => setTouchStartX(e.targetTouches[0].clientX);
  const handleTouchMove = (e: React.TouchEvent) => setTouchEndX(e.targetTouches[0].clientX);
  const handleTouchEnd = () => {
    if (!touchStartX || !touchEndX) return;
    const dist = touchStartX - touchEndX;
    if (dist > 50) nextSlide();
    else if (dist < -50) prevSlide();
    setTouchStartX(null);
    setTouchEndX(null);
  };

  if (!count) {
    // Nothing set up yet: keep the space while loading, otherwise show no carousel
    return loading ? <div className="w-full bg-gray-100 animate-pulse" style={{ aspectRatio: "16 / 9", maxHeight: "70vh" }} /> : null;
  }

  // The banner takes the shape of the current photo, so the photo fills it completely
  // without being cut. Very tall photos are capped so they don't take over the screen.
  const activeRatio = ratios[HERO_SLIDES[currentSlide]?.id] || 16 / 9;

  return (
    <div
      className="relative w-full overflow-hidden bg-black"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label="UG Made Promotional Slides"
      style={{ aspectRatio: String(activeRatio), maxHeight: "75vh", transition: "aspect-ratio 0.5s ease" }}
    >
      {/* Slides */}
      <div
        className="flex h-full transition-transform duration-700 ease-in-out"
        style={{ transform: `translateX(-${currentSlide * 100}%)` }}
      >
        {HERO_SLIDES.map((slide, index) => (
          <div
            key={slide.id}
            className="w-full h-full shrink-0 relative flex items-end"
            aria-hidden={currentSlide !== index}
          >
            {/* Background image */}
            <div className="absolute inset-0">
              {/* The photo fills the whole banner (banner matches the photo's shape) */}
              <SafeImage
                src={slide.image_url}
                alt={slide.title || "UG Made"}
                fill
                priority={index === 0}
                className="object-cover object-center"
                sizes="100vw"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    const r = img.naturalWidth / img.naturalHeight;
                    setRatios((prev) => (prev[slide.id] === r ? prev : { ...prev, [slide.id]: r }));
                  }
                }}
              />
              {/* Light shade only behind the text, so the photo stays clearly visible */}
              {(slide.title || slide.subtitle || slide.badge_text) && (
                <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
              )}
            </div>

            {/* Tap anywhere on the slide to follow its link */}
            {slide.link_url && (
              <Link href={slide.link_url} className="absolute inset-0 z-10" aria-label={slide.title || "Open"} tabIndex={currentSlide === index ? 0 : -1} />
            )}

            {/* Clean minimal slide content (no buttons, few words) */}
            <div className="relative z-[5] w-full sm:max-w-xl px-5 sm:px-10 md:px-16 pb-8 sm:pb-10 pointer-events-none">
              {/* Pill badge */}
              {slide.badge_text && (
                <div className="inline-block mb-1.5">
                  <span className="bg-green-700/90 backdrop-blur-xs text-white text-[10px] sm:text-xs font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full">
                    {slide.badge_text}
                  </span>
                </div>
              )}

              {/* Title - clean and punchy */}
              <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black text-white leading-tight tracking-tight drop-shadow-md">
                {slide.title}
              </h1>

              {/* Subtitle - very short and clean */}
              <p className="text-gray-200 text-xs sm:text-sm font-medium mt-1 drop-shadow-sm max-w-md">
                {slide.subtitle}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Prev / Next arrows */}
      <button
        onClick={prevSlide}
        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition border border-white/20 hidden sm:flex"
        aria-label="Previous slide"
      >
        <ChevronLeft size={20} />
      </button>
      <button
        onClick={nextSlide}
        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition border border-white/20 hidden sm:flex"
        aria-label="Next slide"
      >
        <ChevronRight size={20} />
      </button>

      {/* Dot indicators */}
      <div className="absolute bottom-3 left-0 right-0 z-20 flex items-center justify-center gap-1.5">
        {HERO_SLIDES.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentSlide(idx)}
            className={`transition-all duration-300 rounded-full ${
              currentSlide === idx
                ? "w-6 h-2 bg-white"
                : "w-2 h-2 bg-white/40 hover:bg-white/70"
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
};
