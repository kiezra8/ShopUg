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
    return loading ? <div className="w-full bg-gray-100 animate-pulse" style={{ height: "min(clamp(250px, 66vw, 620px), max(250px, 55vh))" }} /> : null;
  }

  return (
    <div
      className="relative w-full overflow-hidden bg-black"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label="ShopUg Promotional Slides"
    >
      {/* Slides */}
      <div
        className="flex transition-transform duration-700 ease-in-out"
        style={{ transform: `translateX(-${currentSlide * 100}%)` }}
      >
        {HERO_SLIDES.map((slide, index) => (
          <div
            key={slide.id}
            className="w-full shrink-0 relative flex items-end"
            style={{ height: "min(clamp(250px, 66vw, 620px), max(250px, 55vh))" }}
            aria-hidden={currentSlide !== index}
          >
            {/* Background image */}
            <div className="absolute inset-0">
              <SafeImage
                src={slide.image_url}
                alt={slide.title || "ShopUg"}
                fill
                priority={index === 0}
                className="object-cover object-center"
                sizes="100vw"
              />
              {/* Light shade low on the left, just enough for the title to read */}
              {slide.title && (
                <div className="absolute inset-0 bg-gradient-to-tr from-black/60 via-black/10 to-transparent" />
              )}
            </div>

            {/* Tap anywhere on the slide to follow its link */}
            {slide.link_url && (
              <Link href={slide.link_url} className="absolute inset-0 z-10" aria-label={slide.title || "Open"} tabIndex={currentSlide === index ? 0 : -1} />
            )}

            {/* Title only — bottom-left, clean */}
            {slide.title && (
              <div className="relative z-[5] w-[80%] sm:max-w-lg pl-5 pr-3 sm:pl-10 md:pl-14 pb-8 sm:pb-11 text-left pointer-events-none">
                <div className="flex h-[3px] w-10 sm:w-12 rounded-full overflow-hidden mb-2.5" aria-hidden="true">
                  <span className="flex-1 bg-black" />
                  <span className="flex-1 bg-yellow-400" />
                  <span className="flex-1 bg-red-600" />
                </div>
                <h1 className="text-xl sm:text-3xl md:text-4xl font-bold text-white leading-tight tracking-tight [text-shadow:0_1px_12px_rgba(0,0,0,0.35)]">
                  {slide.title}
                </h1>
              </div>
            )}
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
